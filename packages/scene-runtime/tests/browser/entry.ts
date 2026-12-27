/** Bundled into the test page. Exposes the public runtime API only. */
import * as runtime from '../../src/index.js';

Object.assign(globalThis, { cas: runtime });
import * as audio from '@cas/audio';

Object.assign(globalThis, { casAudio: audio });
