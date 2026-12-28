// Built-in demo game: Stonkies Journey (platformer).
// A compact, hand-tuned demo cartridge bundled with the studio for Test Play Game.
import { createProject, createStarterStage } from './art.js';

const CHIPTUNE = {
  tempo: 12,
  lead: [
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 71, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 64, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 71, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 64, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 71, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 64, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 71, 0, 67,
    60, 0, 62, 0, 64, 0, 0, 0, 60, 0, 62, 0, 64, 64, 0, 67,
  ],
  bass: [
    0, 45, 0, 0, 43, 0, 0, 47, 40, 43, 0, 0, 47, 0, 52, 0,
    0, 57, 0, 0, 0, 53, 52, 0, 0, 43, 47, 0, 0, 38, 0, 45,
    0, 41, 0, 0, 0, 43, 43, 0, 40, 60, 0, 64, 0, 60, 55, 0,
    52, 57, 69, 0, 0, 64, 0, 60, 0, 65, 0, 64, 0, 0, 69, 67,
    62, 0, 0, 64, 0, 0, 60, 0, 65, 67, 69, 0, 0, 64, 0, 60,
    60, 0, 62, 64, 65, 0, 62, 60, 0, 60, 0, 60, 0, 67, 69, 71,
    0, 65, 0, 62, 0, 60, 0, 60, 62, 65, 0, 69, 71, 0, 65, 60,
    0, 55, 52, 0, 0, 55, 52, 0, 59, 57, 59, 52, 52, 0, 48, 53,
  ],
};

const DEMO_PALETTES = {
  bg: [
    '#6ec6ff', '#ffffff', '#b8e8ff', '#1a7a3a', '#3fcf5a', '#9be564', '#7a4a1e', '#b87333',
    '#e0a95a', '#5b6478', '#9aa5bd', '#d8e0f0', '#c8323c', '#f4c430', '#9b4dca', '#171a2b',
  ],
  spr: [
    '#000000', '#ffffff', '#c9d4e8', '#7c8aa8', '#3e4a66', '#141826', '#ffd166', '#f6a43a',
    '#ef476f', '#c9184a', '#4cc9f0', '#2a9df4', '#1d5fbf', '#7bd389', '#2fbf71', '#8e5bd9',
  ],
};

export function createDemoProject() {
  const project = createProject('platformer', 'Stonkies Journey', true);
  project.id = 'demo-stonkies-journey';
  project.settings = {
    ...project.settings,
    title: 'STONKIES JOURNEY',
    maker: '01',
    gameCode: 'STO',
    revision: 0,
    region: 1,
    releaseDate: '',
    lives: 3,
    sfx: true,
    music: 'custom',
    chiptune: {
      tempo: CHIPTUNE.tempo,
      lead: CHIPTUNE.lead.slice(),
      bass: CHIPTUNE.bass.slice(),
    },
  };
  project.palettes = {
    bg: DEMO_PALETTES.bg.slice(),
    spr: DEMO_PALETTES.spr.slice(),
  };
  project.levels = [0, 1, 2, 3].map(i => createStarterStage('platformer', i));
  return project;
}
