import http from 'k6/http';
import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';
const WS_URL = __ENV.WS_URL || 'ws://localhost:8000';
const TEST_EMAIL = __ENV.TEST_EMAIL || 'loadtest@closestream.app';
const TEST_PASSWORD = __ENV.TEST_PASSWORD || 'LoadTest!2026';
const TEST_CHANNEL_ID = __ENV.TEST_CHANNEL_ID || '';

const authErrors = new Rate('auth_errors');
const wsErrors = new Rate('ws_errors');

export const options = {
  scenarios: {
    api_and_chat: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '15s', target: 0 },
      ],
      exec: 'apiFlow',
    },
    realtime_fanout: {
      executor: 'constant-vus',
      vus: 10,
      duration: '45s',
      exec: 'wsFanoutFlow',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<500'],
    auth_errors: ['rate<0.01'],
    ws_errors: ['rate<0.02'],
  },
};

export function apiFlow() {
  const loginRes = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  const ok = check(loginRes, {
    'login returned 200 or 429': (r) => r.status === 200 || r.status === 429,
  });
  authErrors.add(!ok);

  if (loginRes.status === 200 && TEST_CHANNEL_ID) {
    const token = loginRes.json('accessToken');
    const msgRes = http.post(
      `${BASE_URL}/channels/${TEST_CHANNEL_ID}/messages`,
      JSON.stringify({ content: `k6 ping ${Date.now()}` }),
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      }
    );
    check(msgRes, {
      'message send ok or rate-limited': (r) => r.status === 201 || r.status === 429,
    });
  }
  sleep(1);
}

export function wsFanoutFlow() {
  const loginRes = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  if (loginRes.status !== 200) {
    wsErrors.add(true);
    sleep(1);
    return;
  }
  const token = loginRes.json('accessToken');
  const res = ws.connect(`${WS_URL}/ws`, {}, (socket) => {
    socket.on('open', () => {
      socket.send(JSON.stringify({ type: 'auth', token }));
      // Watch-party reaction burst test (should be rate-limited cleanly, never crash server)
      if (TEST_CHANNEL_ID) {
        for (let i = 0; i < 12; i += 1) {
          socket.send(
            JSON.stringify({
              type: 'watch.react',
              payload: { channelId: TEST_CHANNEL_ID, emoji: '🔥', id: `k6-${i}` },
            })
          );
        }
      }
      socket.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      socket.setTimeout(() => socket.close(), 2000);
    });
    socket.on('error', () => {
      wsErrors.add(true);
    });
  });
  check(res, { 'ws handshake 101': (r) => r && r.status === 101 });
  sleep(1);
}
