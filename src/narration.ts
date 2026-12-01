/**
 * Narration: LibriVox public-domain reading of "A Visit From Saint Nicholas" by Tasleem Khan (2009).
 * https://archive.org/details/visitfrom_saint_nicholas_0912_librivox
 *
 * `steps` are start times (seconds) for every verse step in story order, found by aligning a
 * speech-to-text word timing pass against the poem. Re-time them here if you swap the recording.
 * Note: this reading includes the pipe couplet, which the book's text leaves out (it plays during
 * the first stanza of spread 7).
 */
export const NARRATION = {
  src: 'audio/narration.mp3',
  reader: 'Tasleem Khan for LibriVox',
  /** where the poem itself ends (the LibriVox outro follows) */
  end: 264.96,
  steps: [21.0, 28.38, 37.48, 45.78, 53.76, 62.41, 69.46, 77.76, 86.24, 94.04, 102.64, 114.2, 130.88, 147.1, 155.48, 165.22, 172.88, 201.6, 218.78, 236.36, 244.46, 253.6],
};
