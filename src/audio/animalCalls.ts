import type { AnimalCall } from './SoundManager';

const MATCHES: readonly [AnimalCall, readonly string[]][] = [
  ['trumpet', ['elephant', 'mammoth', 'rhino', 'apatosaurus', 'triceratops']],
  ['roar', ['lion', 'tiger', 'leopard', 'jaguar', 'cheetah', 'bear', 'rex', 'saurus', 'smilodon', 'croc', 'yeti', 'komodo']],
  ['whistle', ['dolphin', 'orca', 'whale', 'narwhal', 'porpoise', 'manatee']],
  ['squeal', ['chimp', 'monkey', 'gorilla', 'orangutan', 'mandrill', 'baboon', 'lemur', 'seal', 'panda']],
  ['chirp', ['flamingo', 'ostrich', 'penguin', 'eagle', 'peacock', 'macaw', 'raptor']],
];

/** Which call a species makes when tapped; anything unlisted gives a low grunt. */
export function callForSpecies(speciesId: string): AnimalCall {
  // Sea lions would otherwise match "lion"
  if (speciesId.includes('sea_lion')) return 'squeal';
  for (const [call, words] of MATCHES) {
    if (words.some((w) => speciesId.includes(w))) return call;
  }
  return 'grunt';
}
