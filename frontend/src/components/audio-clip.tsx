// Playback of a registered audio version at a cited time span (ADR-86). The bytes come through the ordinary, integrity-verified content
// route (same authorization as opening the file); playback starts at the span's start and pauses at its end. Nothing is cached beyond the page.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { apiBlob, orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";

export const clock = (sec: number) => {
  const t = Math.max(0, sec), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
};

/** The object URL of an audio version, fetched once per page. */
export function useAudioUrl(versionId: string, enabled = true) {
  const { orgId } = useOrg();
  const q = useQuery({
    queryKey: ["audio", orgId, versionId], enabled, staleTime: Infinity, gcTime: 10 * 60_000, retry: false,
    queryFn: async () => URL.createObjectURL((await apiBlob(orgPath(orgId, `versions/${encodeURIComponent(versionId)}/content`))).blob)
  });
  return q;
}

/** A player that seeks to `seek` whenever it changes (a segment clicked) and stops at `until`. */
export function AudioPlayer({ versionId, seek, until, className }: { versionId: string; seek?: { at: number; n: number } | null; until?: number | null; className?: string }) {
  const url = useAudioUrl(versionId);
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const a = ref.current;
    if (!a || !seek || !url.data) return;
    a.currentTime = seek.at;
    void a.play().catch(() => undefined);
  }, [seek, url.data]);
  useEffect(() => {
    const a = ref.current;
    if (!a || until == null) return;
    const stop = () => { if (a.currentTime >= until) a.pause(); };
    a.addEventListener("timeupdate", stop);
    return () => a.removeEventListener("timeupdate", stop);
  }, [until, url.data]);
  if (url.isError) return <p className="text-xs text-status-warning">녹음을 불러오지 못했습니다(권한 또는 무결성 확인 실패).</p>;
  if (!url.data) return <p className="text-xs text-muted-foreground">녹음을 불러오는 중…</p>;
  return <audio ref={ref} controls preload="auto" src={url.data} className={className ?? "h-8 w-full"} />;
}

/** "Listen at the cited place": loads the recording on demand and plays the cited span. */
export function AudioClip({ audio }: { audio: { versionId: string; start: number; end: number; title?: string | null } }) {
  const [on, setOn] = useState<{ at: number; n: number } | null>(null);
  return (
    <span className="block space-y-1">
      <Button type="button" size="xs" variant="outline" onClick={() => setOn({ at: audio.start, n: (on?.n ?? 0) + 1 })}>
        <Play />{audio.title ? `${audio.title} · ` : ""}녹음 듣기 {clock(audio.start)}–{clock(audio.end)}
      </Button>
      {on ? <AudioPlayer versionId={audio.versionId} seek={on} until={audio.end} /> : null}
    </span>
  );
}
