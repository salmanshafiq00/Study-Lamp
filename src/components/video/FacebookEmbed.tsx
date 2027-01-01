"use client";

import * as React from "react";
import { ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getFacebookAppId,
  loadFacebookSdk,
  parseFacebookXfbml,
  type FacebookReadyMessage,
} from "@/lib/facebookSdk";
import {
  computePostPlayScale,
  FACEBOOK_MAX_DISPLAY_WIDTH,
  facebookMaxHeight,
  facebookTargetWidth,
  guessRatio,
  shouldRedraw,
} from "@/lib/facebookFit";
import { isAllowedFacebookUrl } from "@/lib/video-platforms/facebookUrl";
import { cn } from "@/lib/utils";

const SLOW_LOAD_MS = 8_000;
const RESIZE_REDRAW_DEBOUNCE_MS = 300;

export type FacebookEmbedStatus = "loading" | "ready" | "slow" | "failed";

interface Props {
  /** The Reel- or Watch-shaped canonical Facebook URL to embed. */
  href: string;
  /** The original video URL, used as a fallback external link when allowed. */
  videoUrl: string;
  className?: string;
}

/**
 * Renders a Facebook video or Reel via Meta's `fb-video` XFBML plugin.
 * Sizes the player directly via Meta's `data-width` centered inside a 100%-width
 * wrapper, reacts to `xfbml.ready` and `startedPlaying`, and only applies a
 * temporary CSS downscale if the container shrinks after playback starts.
 */
export function FacebookEmbed({ href, videoUrl, className }: Props) {
  const isSafeHref = isAllowedFacebookUrl(href);
  const externalHref = isSafeHref ? href : isAllowedFacebookUrl(videoUrl) ? videoUrl : null;
  const guessedRatio = guessRatio(href);
  const defaultWidth =
    facebookTargetWidth({ parentWidth: FACEBOOK_MAX_DISPLAY_WIDTH, ratio: guessedRatio }) ??
    FACEBOOK_MAX_DISPLAY_WIDTH;

  const baseId = React.useId();
  const appId = getFacebookAppId();

  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const hasPlayedRef = React.useRef(false);
  const heightCorrectedRef = React.useRef(false);
  const renderWidthRef = React.useRef<number | null>(null);
  const lastObservedWidthRef = React.useRef(0);
  const lastObservedMaxHeightRef = React.useRef(Infinity);
  const ratioRef = React.useRef(guessedRatio);
  const resizeDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerSubRef = React.useRef<{ release?: () => void } | null>(null);
  const widenedOnceRef = React.useRef(false);

  const [status, setStatus] = React.useState<FacebookEmbedStatus>(() =>
    isSafeHref ? "loading" : "failed",
  );
  const [renderWidth, setRenderWidth] = React.useState<number | null>(null);
  const [placeholderRatio, setPlaceholderRatio] = React.useState(guessedRatio);
  const [retryCount, setRetryCount] = React.useState(0);
  const [downscale, setDownscale] = React.useState<{
    scale: number;
    displayWidth: number;
    displayHeight: number;
  } | null>(null);

  const applyDownscale = React.useCallback((parentWidth: number, maxHeight: number) => {
    const stage = stageRef.current;
    const iframe = stage?.querySelector("iframe");
    const drawnWidth = renderWidthRef.current || iframe?.offsetWidth || 0;
    const drawnHeight = iframe?.offsetHeight || (drawnWidth > 0 ? Math.round(drawnWidth / ratioRef.current) : 0);
    if (!drawnWidth) return;

    const scale = computePostPlayScale({
      parentWidth,
      drawnWidth,
      drawnHeight,
      maxHeight,
      viewportHeight: window.innerHeight,
    });
    if (scale < 0.99) {
      setDownscale({
        scale,
        displayWidth: Math.round(drawnWidth * scale),
        displayHeight: Math.round(drawnHeight * scale),
      });
    } else {
      setDownscale(null);
    }
  }, []);

  // Measure column width and react to width changes only (ignoring mobile address-bar height changes).
  React.useEffect(() => {
    if (!isSafeHref) return;
    const frame = frameRef.current;
    if (!frame) return;

    const handleWidthMeasurement = () => {
      const parentWidth = frame.clientWidth;
      if (!parentWidth) return;
      const rawMaxHeight = parseFloat(getComputedStyle(frame).maxHeight);
      const maxHeight = Number.isFinite(rawMaxHeight) && rawMaxHeight > 0 ? rawMaxHeight : Infinity;
      const widthChanged = lastObservedWidthRef.current === 0 || Math.abs(parentWidth - lastObservedWidthRef.current) >= 1;
      const cssMaxHeightChanged =
        maxHeight !== lastObservedMaxHeightRef.current &&
        !(maxHeight === Infinity && lastObservedMaxHeightRef.current === Infinity);
      if (!widthChanged && !cssMaxHeightChanged) {
        return;
      }
      lastObservedWidthRef.current = parentWidth;
      lastObservedMaxHeightRef.current = maxHeight;

      const nextTarget = facebookTargetWidth({
        parentWidth,
        ratio: ratioRef.current,
        maxHeight,
        viewportHeight: window.innerHeight,
      });
      if (!nextTarget) return;

      const currentWidth = renderWidthRef.current;
      if (currentWidth === null) {
        renderWidthRef.current = nextTarget;
        setRenderWidth(nextTarget);
        return;
      }

      if (hasPlayedRef.current) {
        applyDownscale(parentWidth, maxHeight);
        return;
      }

      if (parentWidth < currentWidth) {
        applyDownscale(parentWidth, maxHeight);
      }

      if (shouldRedraw({ currentWidth, targetWidth: nextTarget, hasPlayed: false })) {
        if (resizeDebounceRef.current) clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = setTimeout(() => {
          const latestWidth = frame.clientWidth || parentWidth;
          const latestMaxHeight = parseFloat(getComputedStyle(frame).maxHeight) || Infinity;
          const latestTarget = facebookTargetWidth({
            parentWidth: latestWidth,
            ratio: ratioRef.current,
            maxHeight: latestMaxHeight,
            viewportHeight: window.innerHeight,
          });
          if (!latestTarget) return;

          if (hasPlayedRef.current) {
            applyDownscale(latestWidth, latestMaxHeight);
            return;
          }

          if (
            renderWidthRef.current !== null &&
            shouldRedraw({
              currentWidth: renderWidthRef.current,
              targetWidth: latestTarget,
              hasPlayed: false,
            })
          ) {
            renderWidthRef.current = latestTarget;
            setDownscale(null);
            setStatus("loading");
            setRenderWidth(latestTarget);
          }
        }, RESIZE_REDRAW_DEBOUNCE_MS);
      } else {
        setDownscale(null);
      }
    };

    const observer = new ResizeObserver(handleWidthMeasurement);
    observer.observe(frame);
    window.addEventListener("resize", handleWidthMeasurement);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleWidthMeasurement);
      if (resizeDebounceRef.current) {
        clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
    };
  }, [isSafeHref, href, applyDownscale]);

  // Load SDK lazily, subscribe to xfbml.ready before parsing, and manage slow/failed timers.
  React.useEffect(() => {
    if (!isSafeHref || renderWidth === null) return;

    let cancelled = false;
    let readyCallback: ((msg: FacebookReadyMessage) => void) | null = null;
    let stageObserver: ResizeObserver | null = null;
    let settleWidenTimer: ReturnType<typeof setTimeout> | null = null;
    const expectedPlayerId = `${baseId}-${renderWidth}-${retryCount}`;

    const releasePlayerSub = () => {
      playerSubRef.current?.release?.();
      playerSubRef.current = null;
    };

    const slowTimer = globalThis.setTimeout(() => {
      if (!cancelled) {
        setStatus((current) => (current === "loading" ? "slow" : current));
      }
    }, SLOW_LOAD_MS);

    const measureReadyIframe = () => {
      if (cancelled) return;
      const frame = frameRef.current;
      const stage = stageRef.current;
      const iframe = stage?.querySelector("iframe");
      if (!frame || !stage || !iframe) return;

      const drawnWidth = renderWidth;
      const drawnHeight = iframe.offsetHeight;
      if (!drawnWidth || !drawnHeight) return;

      const actualRatio = drawnWidth / drawnHeight;
      ratioRef.current = actualRatio;

      const parentWidth = frame.clientWidth;
      const rawMaxHeight = parseFloat(getComputedStyle(frame).maxHeight);
      const maxHeight = Number.isFinite(rawMaxHeight) && rawMaxHeight > 0 ? rawMaxHeight : Infinity;
      const effectiveMaxH = facebookMaxHeight({ maxHeight, viewportHeight: window.innerHeight });
      const target = facebookTargetWidth({
        parentWidth,
        ratio: actualRatio,
        maxHeight,
        viewportHeight: window.innerHeight,
      });

      // Shrink immediately when a tall video (e.g. 1:1 or 4:5) overflows maxHeight.
      if (
        !hasPlayedRef.current &&
        !heightCorrectedRef.current &&
        target &&
        drawnHeight > effectiveMaxH + 2 &&
        target < renderWidth
      ) {
        if (settleWidenTimer) {
          globalThis.clearTimeout(settleWidenTimer);
          settleWidenTimer = null;
        }
        heightCorrectedRef.current = true;
        renderWidthRef.current = target;
        setPlaceholderRatio(actualRatio);
        setDownscale(null);
        setStatus("loading");
        setRenderWidth(target);
        return;
      }

      // Only widen (e.g. a landscape video shared as a /reel/ URL) after the
      // iframe finishes its initial transient sizing, never from an early intermediate size.
      if (settleWidenTimer) {
        globalThis.clearTimeout(settleWidenTimer);
        settleWidenTimer = null;
      }
      if (!hasPlayedRef.current && !widenedOnceRef.current && target && target > renderWidth) {
        settleWidenTimer = globalThis.setTimeout(() => {
          if (cancelled || hasPlayedRef.current || widenedOnceRef.current) return;
          const settledIframe = stageRef.current?.querySelector("iframe");
          const settledHeight = settledIframe?.offsetHeight || 0;
          if (!settledHeight) return;
          const settledRatio = renderWidth / settledHeight;
          const latestParentWidth = frameRef.current?.clientWidth || parentWidth;
          const latestRawMaxH = frameRef.current ? parseFloat(getComputedStyle(frameRef.current).maxHeight) : maxHeight;
          const latestMaxH = Number.isFinite(latestRawMaxH) && latestRawMaxH > 0 ? latestRawMaxH : Infinity;
          const settledTarget = facebookTargetWidth({
            parentWidth: latestParentWidth,
            ratio: settledRatio,
            maxHeight: latestMaxH,
            viewportHeight: window.innerHeight,
          });
          if (
            settledTarget &&
            shouldRedraw({
              currentWidth: renderWidth,
              targetWidth: settledTarget,
              hasPlayed: false,
            }) &&
            settledTarget > renderWidth
          ) {
            widenedOnceRef.current = true;
            ratioRef.current = settledRatio;
            renderWidthRef.current = settledTarget;
            setPlaceholderRatio(settledRatio);
            setDownscale(null);
            setStatus("loading");
            setRenderWidth(settledTarget);
          }
        }, 450);
      }

      const scale = computePostPlayScale({
        parentWidth,
        drawnWidth,
        drawnHeight,
        maxHeight,
        viewportHeight: window.innerHeight,
      });
      if (scale < 0.99) {
        setDownscale({
          scale,
          displayWidth: Math.round(drawnWidth * scale),
          displayHeight: Math.round(drawnHeight * scale),
        });
      } else {
        setDownscale(null);
      }
    };

    loadFacebookSdk()
      .then(() => {
        if (cancelled || !window.FB) return;
        const stage = stageRef.current;
        if (!stage) return;

        readyCallback = (msg: FacebookReadyMessage) => {
          if (cancelled || msg.type !== "video" || msg.id !== expectedPlayerId) return;
          globalThis.clearTimeout(slowTimer);
          setStatus("ready");
          releasePlayerSub();
          const sub = msg.instance?.subscribe?.("startedPlaying", () => {
            hasPlayedRef.current = true;
          });
          if (sub) playerSubRef.current = sub;

          requestAnimationFrame(measureReadyIframe);
          if (typeof ResizeObserver !== "undefined") {
            stageObserver = new ResizeObserver(measureReadyIframe);
            stageObserver.observe(stage);
          }
        };

        window.FB.Event?.subscribe("xfbml.ready", readyCallback);
        parseFacebookXfbml(stage);
      })
      .catch(() => {
        if (cancelled) return;
        globalThis.clearTimeout(slowTimer);
        setStatus("failed");
      });

    return () => {
      cancelled = true;
      globalThis.clearTimeout(slowTimer);
      if (settleWidenTimer) globalThis.clearTimeout(settleWidenTimer);
      stageObserver?.disconnect();
      if (readyCallback && typeof window !== "undefined") {
        window.FB?.Event?.unsubscribe("xfbml.ready", readyCallback);
      }
      releasePlayerSub();
    };
  }, [isSafeHref, baseId, href, renderWidth, retryCount]);

  function handleRetry() {
    hasPlayedRef.current = false;
    heightCorrectedRef.current = false;
    widenedOnceRef.current = false;
    setDownscale(null);
    setStatus("loading");
    setRetryCount((count) => count + 1);
  }

  const activeWidth = renderWidth ?? defaultWidth;
  const playerId = `${baseId}-${activeWidth}-${retryCount}`;
  const stageKey = `${href}:${activeWidth}:${retryCount}`;

  const stageBoxStyle: React.CSSProperties = downscale
    ? {
        width: `${downscale.displayWidth}px`,
        height: `${downscale.displayHeight}px`,
      }
    : status === "ready"
      ? {
          width: `${activeWidth}px`,
          maxWidth: "100%",
        }
      : {
          width: `${activeWidth}px`,
          maxWidth: "100%",
          aspectRatio: String(placeholderRatio),
        };

  return (
    <div className="w-full">
      <div
        ref={frameRef}
        className={cn(
          "relative z-0 flex w-full justify-center overflow-hidden rounded-xl",
          status !== "ready" && "bg-secondary/40",
          className,
        )}
      >
        {status === "failed" ? (
          <div
            style={{ width: `${activeWidth}px`, maxWidth: "100%", aspectRatio: String(placeholderRatio) }}
            className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-secondary p-6 text-center text-card-foreground"
          >
            <p className="text-sm font-medium">
              {isSafeHref ? "Could not load the Facebook player." : "This Facebook video URL cannot be embedded."}
            </p>
            <p className="max-w-xs text-xs text-muted-foreground">
              {isSafeHref
                ? "It may be private, removed, or blocked by a browser privacy setting."
                : "Only secure HTTPS Facebook links can be embedded here."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isSafeHref && (
                <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
              )}
              {externalHref && (
                <Button asChild size="sm">
                  <a href={externalHref} target="_blank" rel="noopener noreferrer">
                    Open on Facebook
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl" style={stageBoxStyle}>
            {status !== "ready" && (
              <div
                aria-busy="true"
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-center text-card-foreground"
              >
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium">
                  {status === "slow" ? "Still waiting on Facebook…" : "Loading Facebook video…"}
                </p>
                {status === "slow" && (
                  <p className="max-w-xs text-xs text-muted-foreground">
                    If this stays blank, the video may be private or restricted. You can open it on Facebook below.
                  </p>
                )}
              </div>
            )}

            <div
              key={stageKey}
              ref={stageRef}
              style={
                downscale
                  ? {
                      width: `${activeWidth}px`,
                      transformOrigin: "top left",
                      transform: `scale(${downscale.scale})`,
                    }
                  : { width: `${activeWidth}px`, maxWidth: "100%" }
              }
            >
              <div
                id={playerId}
                className="fb-video"
                data-href={href}
                data-width={String(activeWidth)}
                data-show-text="false"
                data-allowfullscreen="true"
                {...(appId ? { "data-app-id": appId } : {})}
              />
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 px-4 text-xs text-muted-foreground md:px-0">
        <span>Facebook playback does not sync watch position.</span>
        {externalHref && (
          <a
            href={externalHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-medium text-primary underline underline-offset-4 hover:text-primary/80"
          >
            Open on Facebook
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}
