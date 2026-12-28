// Builds sample ROMs with Node to catch assembly or payload-size regressions.
import { createProject } from '../js/art.js';
import { createDemoProject } from '../js/demo.js';
import { buildRom } from '../js/snes/rom.js';

function verify(name, project) {
  let built;
  try {
    built = buildRom(project);
  } catch (err) {
    console.error(`${name}: ${err.message}`);
    process.exit(1);
  }
  const b = built.info;
  console.log(`${name}: payload ${b.payloadBytes} bytes (${b.bankFree} spare), checksum ${b.checksumHex}, ${built.warnings.length} warning(s)`);
  if (b.bankFree < 0) throw new Error(`${name}: program exceeds bank 0`);
  if (!/^0x[0-9A-F]{4}$/.test(b.checksumHex)) throw new Error(`${name}: bad checksum`);
  if (b.complementHex !== '0x' + ((b.checksum ^ 0xFFFF) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')) {
    throw new Error(`${name}: checksum complement mismatch`);
  }
  return built;
}

const platformer = createProject('platformer', 'Verify Platformer', true);
const L = platformer.levels[0];
[19, 20, 21, 22, 23].forEach((id, i) => { L.entities[4 * L.cols + 6 + i] = id; });
verify('platformer + custom enemies', platformer);

const shmup = createProject('shmup', 'Verify Shooter');
const S = shmup.levels[0];
[7, 8, 9, 10, 11].forEach((id, i) => { S.entities[4 * 16 + 2 + i] = id; });
verify('shmup + custom enemies', shmup);

verify('demo', createDemoProject());
console.log('ROM checks passed');
