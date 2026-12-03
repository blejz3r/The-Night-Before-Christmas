/**
 * The recordings, as data URLs. A module of their own so they are fetched only when sound is switched
 * on (it is off by default); audio.ts imports it on demand.
 */
import page1 from './sounds/page1.ogg?inline';
import page2 from './sounds/page2.ogg?inline';
import page3 from './sounds/page3.ogg?inline';
import fire from './sounds/fire.m4a?inline';
import bells from './sounds/bells.m4a?inline';

export default [page1, page2, page3, fire, bells];
