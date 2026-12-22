// The motion accents of a page's players (P1-148): the rail fill, the flow dashes, the arrival
// ring, the drop mark, the latency badge and the rise of a new row. The mount script has loaded the
// players and shown their first frame before this runs, so that frame never waits for it.
//
// The first import adds no code of its own: this script's name comes first of the player's scripts,
// so its imports order the modules of the shared chunk. In the mount script's order the chunk is
// about 400 B smaller after gzip.
import '@sda/player/element';
import { accents, labels, play } from '../../../player/src/accents/index.ts';

accents.labels = labels;
accents.play = play;
