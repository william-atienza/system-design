// The motion accents of a page's players (P1-148): the rail fill, the flow dashes, the arrival
// ring, the drop mark, the latency badge and the rise of a new row. The mount script has loaded the
// players and shown their first frame before this runs, so that frame never waits for it.
//
// The first three imports add no code of their own: this script's name comes first of the player's
// scripts, so its imports order the modules of the shared chunk, and gzip finds more repeats when
// like modules are near each other. The renderer and the accessibility layer first make the chunk
// about 500 B smaller than the element alone (P0-84). The order changes nothing else.
import '../../../player/src/render/svg/renderer.ts';
import '../../../player/src/a11y/layer.ts';
import '@sda/player/element';
import { accents, labels, play } from '../../../player/src/accents/index.ts';

accents.labels = labels;
accents.play = play;
