/** Everything authored in this tab. Lost on reload; every build starts from the source package. */
import { sha256, type BuildInput, type CaptionDoc, type Decision, type SceneBrief, type Suggestions, type DraftCaption, type PackageFiles, type SfxPlacement, type Transcript, type VoiceOverInput } from '@cas/authoring';
import { useRef, useState } from 'react';
import { loadSampleFiles, sampleAudioSources } from '../sample.js';

type VoiceOvers = ReadonlyMap<string, VoiceOverInput>;

export function useAuthoring() {
  /** What the preview shows; null is the source package. */
  const [built, setBuilt] = useState<PackageFiles | null>(null);
  const [voiceOvers, setVoiceOvers] = useState<VoiceOvers>(new Map());
  const [docs, setDocs] = useState<ReadonlyMap<string, CaptionDoc>>(new Map());
  const [transcripts, setTranscripts] = useState<ReadonlyMap<string, Transcript>>(new Map());
  /** Caption documents as the user approved them. */
  const [accepted, setAccepted] = useState<ReadonlyMap<string, CaptionDoc>>(new Map());
  const [sfx, setSfx] = useState<readonly SfxPlacement[]>([]);
  /** Sounds of accepted Horror Intelligence suggestions, kept apart from hand-added ones. */
  const [auto, setAuto] = useState<readonly SfxPlacement[]>([]);
  const [briefs, setBriefs] = useState<Readonly<Record<string, SceneBrief>>>({});
  const [decisions, setDecisions] = useState<ReadonlyMap<string, Decision>>(new Map());
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const source = useRef<PackageFiles | null>(null);
  /** Never goes down, so one version number never names two approved contents. */
  const lastVersion = useRef(0);

  const base = async () => (source.current ??= await loadSampleFiles(new AbortController().signal));

  async function compose(nextVoiceOvers: VoiceOvers = voiceOvers, nextAccepted: ReadonlyMap<string, CaptionDoc> = accepted, nextSfx: readonly SfxPlacement[] = sfx, nextAuto: readonly SfxPlacement[] = auto): Promise<BuildInput> {
    const files = await base();
    const captions = new Map<string, DraftCaption[]>();
    for (const [sceneId, doc] of nextAccepted) {
      const voice = nextVoiceOvers.get(sceneId);
      // Captions belong to one recording at one position.
      if (voice && doc.voStartFrame === (voice.startFrame ?? 0) && doc.audioSha256 === (await sha256(voice.bytes))) captions.set(sceneId, doc.captions);
    }
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))) as { packageVersion: number };
    return {
      base: files, voiceOvers: nextVoiceOvers, captions, sfx: [...nextSfx, ...nextAuto], audioSources: sampleAudioSources,
      packageVersion: Math.max(lastVersion.current, manifest.packageVersion) + 1,
    };
  }

  return {
    built, voiceOvers, docs, transcripts, accepted, sfx, auto, briefs, decisions, suggestions, setBriefs, setDecisions, setSuggestions, base, compose,
    setDoc: (doc: CaptionDoc) => setDocs((all) => new Map(all).set(doc.sceneId, doc)),
    setTranscript: (sceneId: string, t: Transcript) => setTranscripts((all) => new Map(all).set(sceneId, t)),
    /** Shows a draft on the stage without creating a version. */
    preview: (files: PackageFiles) => setBuilt(files),
    commit(files: PackageFiles, version: number, nextVoiceOvers: VoiceOvers, nextAccepted: ReadonlyMap<string, CaptionDoc>, nextSfx: readonly SfxPlacement[] = sfx, nextAuto: readonly SfxPlacement[] = auto) {
      lastVersion.current = version;
      setVoiceOvers(nextVoiceOvers);
      setAccepted(nextAccepted);
      setSfx(nextSfx);
      setAuto(nextAuto);
      setBuilt(files);
    },
    reset() {
      setBuilt(null);
      setVoiceOvers(new Map());
      setDocs(new Map());
      setTranscripts(new Map());
      setAccepted(new Map());
      setSfx([]);
      setAuto([]);
      setBriefs({});
      setDecisions(new Map());
      setSuggestions(null);
    },
  };
}

export type Authoring = ReturnType<typeof useAuthoring>;
