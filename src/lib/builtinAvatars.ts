import projectionistCatImg from '../assets/images/avatar_projectionist_cat_1797705361926.jpg';
import neonAstronautImg from '../assets/images/avatar_neon_astronaut_1797705362251.jpg';
import midnightFoxImg from '../assets/images/avatar_midnight_fox_1797705363358.jpg';
import cinemaPandaImg from '../assets/images/avatar_cinema_panda_1797705362794.jpg';
import synthRobotImg from '../assets/images/avatar_synth_robot_1797705363559.jpg';
import loungeOwlImg from '../assets/images/avatar_lounge_owl_1797705363556.jpg';

export interface BuiltinAvatar {
  id: string;
  label: string;
  category: 'mascots' | 'emblems';
  url: string;
}

export const BUILTIN_AVATARS: BuiltinAvatar[] = [
  {
    id: 'cat-projectionist',
    label: 'Popcorn Cat',
    category: 'mascots',
    url: projectionistCatImg,
  },
  {
    id: 'neon-astronaut',
    label: 'Star Voyager',
    category: 'mascots',
    url: neonAstronautImg,
  },
  {
    id: 'midnight-fox',
    label: 'Synth Fox',
    category: 'mascots',
    url: midnightFoxImg,
  },
  {
    id: 'cinema-panda',
    label: '3D Red Panda',
    category: 'mascots',
    url: cinemaPandaImg,
  },
  {
    id: 'synth-robot',
    label: 'Reel Bot',
    category: 'mascots',
    url: synthRobotImg,
  },
  {
    id: 'lounge-owl',
    label: 'Critic Owl',
    category: 'mascots',
    url: loungeOwlImg,
  },
  {
    id: 'emblem-clapper',
    label: 'Director Cut',
    category: 'emblems',
    url: '/avatars/cinema-clapper.svg',
  },
  {
    id: 'emblem-popcorn',
    label: 'Velvet Popcorn',
    category: 'emblems',
    url: '/avatars/velvet-popcorn.svg',
  },
  {
    id: 'emblem-reel',
    label: '35mm Reel',
    category: 'emblems',
    url: '/avatars/golden-reel.svg',
  },
  {
    id: 'emblem-synth',
    label: 'Late Synth',
    category: 'emblems',
    url: '/avatars/synth-wave.svg',
  },
  {
    id: 'emblem-ticket',
    label: 'VIP Pass',
    category: 'emblems',
    url: '/avatars/ticket-stub.svg',
  },
  {
    id: 'emblem-moon',
    label: 'Night Owl Moon',
    category: 'emblems',
    url: '/avatars/lunar-lounge.svg',
  },
];

export function getDefaultBuiltinAvatar(): string {
  return BUILTIN_AVATARS[0].url;
}
