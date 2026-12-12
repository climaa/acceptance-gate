// `pnpm manual:narrate --tour <product>/<tour> --locale <en|es>`
//
// Asks VoiceStudio on 127.0.0.1:3900 for one clip per tour step, in the voice
// `lib/narrate.ts` names, and writes `<n>.wav` and `narration.json` to
// `~/Movies/<product>/manual/<tour>/<locale>/` (PLAN-manual-tours §5.4, §9).
// Never into the repository: a person runs it, listens to every clip, and
// `pnpm manual:export` reads what it wrote. It is in no gate list, and no test
// calls VoiceStudio: the decisions live in `lib/narrate.ts`, tested against a
// stubbed client.
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  NarrateError,
  clipLine,
  narrate,
  narrationLines,
  parseNarrateArgs,
  voiceStudioClient,
} from '../lib/narrate';
import { PRODUCT } from '../lib/product';

async function main(): Promise<void> {
  const args = parseNarrateArgs(process.argv.slice(2));
  const lines = narrationLines([PRODUCT], args);
  const studio = voiceStudioClient(fetch);
  const { manifest, clips } = await narrate(studio, args, lines, () => new Date());
  const dir = join(homedir(), 'Movies', args.product, 'manual', args.tour, args.locale);

  mkdirSync(dir, { recursive: true });
  for (const clip of clips) {
    writeFileSync(join(dir, clip.file), clip.bytes);
    console.log(clipLine(clip));
  }
  writeFileSync(join(dir, 'narration.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const totalMs = clips.reduce((sum, clip) => sum + clip.info.durationMs, 0);
  console.log(
    `${clips.length} clip(s), ${(totalMs / 1000).toFixed(1)} s in all, voice "${manifest.voice.profile}" on ${manifest.voice.engine}`,
  );
  console.log(`wrote ${clips.length + 1} files under ${dir}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    if (!(error instanceof NarrateError)) throw error;
    console.error(error.message);
    process.exit(2);
  });
}
