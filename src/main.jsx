import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

let spotifyApiPromise;

function formatNumber(value) {
  return String(value).padStart(2, '0');
}

function spotifyTrackUri(spotifyUrl) {
  if (!spotifyUrl) return null;

  try {
    const parsed = new URL(spotifyUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'open.spotify.com') return null;
    const [kind, id] = parsed.pathname.split('/').filter(Boolean);
    return kind === 'track' && /^[A-Za-z0-9]+$/.test(id || '') ? `spotify:track:${id}` : null;
  } catch {
    return null;
  }
}

function loadSpotifyIframeApi() {
  if (window.openWhenSpotifyIframeApi) {
    return Promise.resolve(window.openWhenSpotifyIframeApi);
  }
  if (spotifyApiPromise) return spotifyApiPromise;

  spotifyApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => {
      spotifyApiPromise = null;
      reject(new Error('Spotify took too long to respond.'));
    }, 12000);

    window.onSpotifyIframeApiReady = (api) => {
      window.clearTimeout(timeout);
      window.openWhenSpotifyIframeApi = api;
      resolve(api);
    };
    script.src = 'https://open.spotify.com/embed/iframe-api/v1?utm_source=generator';
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      spotifyApiPromise = null;
      reject(new Error('Spotify could not be loaded.'));
    };
    document.head.appendChild(script);
  });

  return spotifyApiPromise;
}

function useDialogBehavior(dialogRef, initialFocusRef, onClose, enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;

    const previousFocus = document.activeElement;
    const previousBodyStyles = document.body.getAttribute('style');
    const previousScrollBehavior = document.documentElement.style.scrollBehavior;
    const scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    initialFocusRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), a[href]'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousBodyStyles === null) {
        document.body.removeAttribute('style');
      } else {
        document.body.setAttribute('style', previousBodyStyles);
      }
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, scrollY);
      document.documentElement.style.scrollBehavior = previousScrollBehavior;
      if (previousFocus instanceof HTMLElement && previousFocus !== document.body) {
        previousFocus.focus();
      }
    };
  }, [dialogRef, initialFocusRef, onClose, enabled]);
}

function CassetteCard({ cassette, index, cassetteCount, onOpen, recipient }) {
  const pointerStartRef = useRef(null);
  const locked = Boolean(cassette.locked);
  const cardLabel = locked
    ? `${cassette.title}, sealed until 27 January 2027`
    : `${cassette.title}: ${cassette.prompt}`;

  function handlePointerDown(event) {
    pointerStartRef.current = event.pointerType === 'touch'
      ? { x: event.clientX, y: event.clientY, moved: false }
      : null;
  }

  function handlePointerMove(event) {
    const start = pointerStartRef.current;
    if (start && (Math.abs(event.clientX - start.x) > 10 || Math.abs(event.clientY - start.y) > 10)) {
      start.moved = true;
    }
  }

  function handleOpen(event) {
    if (pointerStartRef.current?.moved) {
      event.preventDefault();
      pointerStartRef.current = null;
      return;
    }
    pointerStartRef.current = null;
    onOpen(cassette);
  }

  return (
    <button
      className={`cassette-card${index === 0 ? ' cassette-card--first' : ''}${locked ? ' cassette-card--locked' : ''}`}
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerCancel={() => { pointerStartRef.current = null; }}
      onClick={handleOpen}
      disabled={locked}
      aria-label={cardLabel}
      aria-disabled={locked}
    >
      <span className="cassette-shell">
        <span className="cassette-topline">
          <span>OW / SIDE A</span>
          <span>{formatNumber(index + 1)} / {formatNumber(cassetteCount)}</span>
        </span>
        <span className="cassette-label">
          <span className="label-overline">{cassette.situation}</span>
          <span className="cassette-title">{cassette.title}</span>
          <span className="cassette-blurb">{cassette.locked ? 'Sealed for your birthday.' : cassette.blurb}</span>
          {cassette.alwaysOpen && <span className="handwritten-label">always open</span>}
        </span>
        <span className="ringed-disc" aria-hidden="true" />
        <span className="cassette-bottomline">
          <span>{locked ? 'SEALED · 27 JAN 2027' : `${recipient} EDITION`}</span>
          <span>{locked ? 'SEALED' : `${formatNumber(cassette.tracks.length)} TRACKS`}</span>
        </span>
        {locked && <span className="seal-stamp">SEALED<br />27 JAN</span>}
      </span>
    </button>
  );
}

function SpotifyPlayback({ track, sessionKey, onPlaybackChange, onPrevious, onNext }) {
  const hostRef = useRef(null);
  const controllerRef = useRef(null);
  const controllerReadyRef = useRef(false);
  const controllerGenerationRef = useRef(0);
  const controllerInitializingRef = useRef(false);
  const loadedUriRef = useRef(null);
  const activeAttemptRef = useRef(null);
  const playingRef = useRef(false);
  const clipPauseRequestedRef = useRef(false);
  const connectionTimeoutRef = useRef(null);
  const controllerReadyTimeoutRef = useRef(null);
  const requestRef = useRef(0);
  const currentUriRef = useRef(null);
  const currentTrackRef = useRef(track);
  const [playing, setPlaying] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [spotifyFallback, setSpotifyFallback] = useState(false);
  const [status, setStatus] = useState(track.spotifyUrl ? 'LOADING SPOTIFY' : 'SPOTIFY LINK NEEDED');
  const uri = spotifyTrackUri(track.spotifyUrl);
  const trackId = uri?.split(':')[2];
  currentUriRef.current = uri;
  currentTrackRef.current = track;

  function clearTimers() {
    window.clearTimeout(connectionTimeoutRef.current);
  }

  function currentAttempt() {
    let attempt = activeAttemptRef.current;
    const currentUri = currentUriRef.current;
    if (!attempt || attempt.uri !== currentUri || attempt.requestId !== requestRef.current) {
      attempt = {
        requestId: requestRef.current,
        uri: currentUri,
        controller: controllerRef.current,
        started: false,
      };
      activeAttemptRef.current = attempt;
    }
    return attempt;
  }

  function confirmPlaying(attempt) {
    if (
      !attempt
      || attempt.requestId !== requestRef.current
      || attempt.uri !== currentUriRef.current
      || attempt.started
    ) return;

    attempt.started = true;
    window.clearTimeout(connectionTimeoutRef.current);
    playingRef.current = true;
    setPlaying(true);
    onPlaybackChange(true);
    setStatus('PLAYING IN SPOTIFY');
  }

  function handlePlaybackStarted(event) {
    const eventUri = event?.data?.playingURI;
    const currentUri = currentUriRef.current;
    if (!currentUri || eventUri !== currentUri) return;
    confirmPlaying(currentAttempt());
  }

  function handlePlaybackUpdate(event) {
    const data = event?.data;
    const currentUri = currentUriRef.current;
    if (!data || !currentUri || data.playingURI !== currentUri) return;

    if (data.isPaused) {
      activeAttemptRef.current = null;
      clearTimers();
      playingRef.current = false;
      setPlaying(false);
      onPlaybackChange(false);
      setStatus('PAUSED');
      return;
    }

    const clipSeconds = Number(currentTrackRef.current.clipSeconds);
    const duration = Number(data.duration);
    const position = Number(data.position);
    const clipEnd = (
      (Number(currentTrackRef.current.startAt) || 0) + clipSeconds
    ) * 1000;
    if (
      Number.isFinite(clipSeconds)
      && clipSeconds > 0
      && Number.isFinite(duration)
      && duration > (clipSeconds + 2) * 1000
      && Number.isFinite(position)
      && position >= clipEnd
      && !clipPauseRequestedRef.current
    ) {
      clipPauseRequestedRef.current = true;
      try {
        controllerRef.current?.pause();
        setStatus('CLIP COMPLETE');
      } catch (error) {
        console.error('Spotify could not pause at the end of this clip.', error);
        setStatus('TAP SPOTIFY PLAYER');
      }
      return;
    }

    if (data.isBuffering) {
      setStatus('BUFFERING IN SPOTIFY');
    } else {
      setStatus('PLAYING IN SPOTIFY');
    }
    confirmPlaying(currentAttempt());
  }

  function requestPause() {
    requestRef.current += 1;
    activeAttemptRef.current = null;
    clearTimers();
    try {
      controllerRef.current?.pause();
      setStatus('PAUSING IN SPOTIFY');
    } catch (error) {
      console.error('Spotify could not pause this track.', error);
      setStatus('TAP SPOTIFY PLAYER');
    }
  }

  useLayoutEffect(() => {
    const shouldPause = playingRef.current || activeAttemptRef.current;
    requestRef.current += 1;
    activeAttemptRef.current = null;
    clearTimers();
    clipPauseRequestedRef.current = false;
    if (controllerRef.current && shouldPause) {
      try {
        controllerRef.current.pause();
      } catch (error) {
        console.error('Spotify could not pause after the track changed.', error);
      }
    }
    playingRef.current = false;
    setPlaying(false);
    setPlayerReady(controllerReadyRef.current);
    setSpotifyFallback(false);
    setStatus(
      !uri
        ? 'SPOTIFY LINK NEEDED'
        : controllerReadyRef.current
          ? 'READY WHEN YOU ARE'
          : 'LOADING SPOTIFY'
    );
    onPlaybackChange(false);

    if (!uri) {
      loadedUriRef.current = null;
    } else if (
      controllerRef.current
      && controllerReadyRef.current
      && loadedUriRef.current !== uri
    ) {
      try {
        controllerRef.current.loadUri(uri, false, Number(track.startAt) || 0);
        loadedUriRef.current = uri;
      } catch (error) {
        console.error('Spotify could not load this track.', error);
        setStatus('TAP SPOTIFY PLAYER');
      }
    }

    return () => {
      const shouldPause = playingRef.current || activeAttemptRef.current;
      requestRef.current += 1;
      activeAttemptRef.current = null;
      clearTimers();
      if (controllerRef.current && shouldPause) {
        try {
          controllerRef.current.pause();
        } catch (error) {
          console.error('Spotify could not pause after the track changed.', error);
        }
      }
      playingRef.current = false;
    };
  }, [track.title, track.spotifyUrl, track.startAt, track.clipSeconds, onPlaybackChange, sessionKey, uri]);

  useEffect(() => {
    const generation = controllerGenerationRef.current + 1;
    controllerGenerationRef.current = generation;
    return () => {
      const shouldPause = playingRef.current || activeAttemptRef.current;
      controllerGenerationRef.current += 1;
      requestRef.current += 1;
      activeAttemptRef.current = null;
      clearTimers();
      window.clearTimeout(controllerReadyTimeoutRef.current);
      if (controllerRef.current) {
        if (shouldPause) controllerRef.current.pause();
        controllerRef.current.destroy();
      }
      controllerRef.current = null;
      controllerReadyRef.current = false;
      controllerInitializingRef.current = false;
      loadedUriRef.current = null;
      playingRef.current = false;
    };
  }, [sessionKey]);

  useEffect(() => {
    if (!uri || !hostRef.current || controllerRef.current || controllerInitializingRef.current) return;

    controllerInitializingRef.current = true;
    const generation = controllerGenerationRef.current;
    const host = hostRef.current;
    loadSpotifyIframeApi()
      .then((api) => {
        if (generation !== controllerGenerationRef.current || !hostRef.current) {
          controllerInitializingRef.current = false;
          return;
        }
        const initialUri = currentUriRef.current;
        if (!initialUri) {
          controllerInitializingRef.current = false;
          return;
        }
        api.createController(
          host,
          { uri: initialUri, width: '100%', height: 80 },
          (controller) => {
            controllerInitializingRef.current = false;
            if (generation !== controllerGenerationRef.current || !hostRef.current) {
              controller.destroy();
              return;
            }
            controllerRef.current = controller;
            loadedUriRef.current = initialUri;
            controllerReadyTimeoutRef.current = window.setTimeout(() => {
              if (
                generation !== controllerGenerationRef.current
                || controllerReadyRef.current
                || !currentUriRef.current
              ) return;
              console.error('Spotify player did not become ready.');
              controller.destroy();
              controllerRef.current = null;
              controllerInitializingRef.current = false;
              host.replaceChildren();
              setSpotifyFallback(true);
              setStatus('TAP SPOTIFY PLAYER');
            }, 10000);
            controller.addListener('ready', () => {
              if (
                generation !== controllerGenerationRef.current
                || controllerRef.current !== controller
              ) return;
              window.clearTimeout(controllerReadyTimeoutRef.current);
              const currentUri = currentUriRef.current;
              if (currentUri && loadedUriRef.current !== currentUri) {
                controller.loadUri(
                  currentUri,
                  false,
                  Number(currentTrackRef.current.startAt) || 0
                );
                loadedUriRef.current = currentUri;
              }
              controllerReadyRef.current = true;
              setPlayerReady(true);
              setStatus(currentUri ? 'READY WHEN YOU ARE' : 'SPOTIFY LINK NEEDED');
            });
            controller.addListener('playback_started', handlePlaybackStarted);
            controller.addListener('playback_update', handlePlaybackUpdate);
          }
        );
      })
      .catch((error) => {
        if (generation !== controllerGenerationRef.current) return;
        controllerInitializingRef.current = false;
        if (!currentUriRef.current) return;
        console.error('Spotify playback could not start.', error);
        host.replaceChildren();
        setSpotifyFallback(true);
        setStatus('TAP SPOTIFY PLAYER');
      });
  }, [uri, sessionKey]);

  useEffect(() => () => {
    clearTimers();
  }, []);

  function togglePlayback() {
    if (!uri) return;
    if (playingRef.current || activeAttemptRef.current) {
      requestPause();
      return;
    }

    const controller = controllerRef.current;
    if (!controller || !controllerReadyRef.current) {
      setStatus('SPOTIFY PLAYER LOADING');
      return;
    }

    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    clearTimers();
    clipPauseRequestedRef.current = false;
    const attempt = {
      requestId,
      uri,
      controller,
      started: false,
    };
    activeAttemptRef.current = attempt;
    setStatus('CONNECTING TO SPOTIFY');
    try {
      if (loadedUriRef.current !== uri) {
        controller.loadUri(uri, false, Number(track.startAt) || 0);
        loadedUriRef.current = uri;
      }
      controller.seek(Number(track.startAt) || 0);
      controller.play();
      connectionTimeoutRef.current = window.setTimeout(() => {
        if (activeAttemptRef.current === attempt && !attempt.started) {
          setStatus('TAP SPOTIFY PLAYER');
        }
      }, 4000);
    } catch (error) {
      console.error('Spotify playback could not start.', error);
      setStatus('TAP SPOTIFY PLAYER');
    }
  }

  return (
    <div className="ipod-unit">
      <div className="ipod-screen">
        <div className="ipod-screen-top"><span>NOW ON SIDE A</span></div>
        <span className="ipod-status" aria-live="polite">{status}</span>
        {uri && (
          <a
            className="spotify-open-link"
            href={track.spotifyUrl}
            target="_blank"
            rel="noreferrer"
          >
            OPEN SPOTIFY
          </a>
        )}
      </div>
      <div
        className={`spotify-iframe-slot${uri ? ' spotify-iframe-slot--active' : ''}`}
        aria-hidden={!uri}
        aria-label={uri ? 'Spotify player' : undefined}
      >
        <div className="spotify-api-host">
          <div ref={hostRef} />
        </div>
        {spotifyFallback && trackId && (
          <iframe
            className="spotify-fallback-player"
            src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator`}
            title={`Spotify player for ${track.title}`}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        )}
      </div>
      <div className="ipod-controls">
        <button type="button" className="skip-button" onClick={onPrevious} aria-label="Previous track">
          PREV
        </button>
        <div className="ipod-wheel" role="group" aria-label="iPod playback wheel">
          <span className="wheel-label" aria-hidden="true">PLAY / PAUSE</span>
          <button
            className="wheel-center"
            type="button"
            onClick={togglePlayback}
            disabled={!uri || !playerReady}
            aria-label={
              !uri
                ? `Spotify link needed for ${track.title}`
                : `${playing ? 'Pause' : 'Play'} ${track.title}`
            }
            aria-pressed={uri ? playing : undefined}
          >
            {playing ? 'PAUSE' : 'PLAY'}
          </button>
        </div>
        <button type="button" className="skip-button" onClick={onNext} aria-label="Next track">
          NEXT
        </button>
      </div>
    </div>
  );
}

function CassetteDialog({ cassette, cassetteIndex, cassetteCount, recipient, onClose }) {
  const dialogRef = useRef(null);
  const contentRef = useRef(null);
  const closeRef = useRef(null);
  const [selection, setSelection] = useState({ cassetteId: null, index: 0 });
  const [nightDrive, setNightDrive] = useState(false);
  const tracks = cassette.tracks;
  const trackIndex = cassette && selection.cassetteId === cassette.id ? selection.index : 0;
  const track = tracks[trackIndex] || tracks[0];
  const trackCount = tracks.length;
  useDialogBehavior(dialogRef, closeRef, onClose);

  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [cassette.id, trackIndex]);

  function selectTrack(index) {
    if (cassette) setSelection({ cassetteId: cassette.id, index });
  }

  const previousTrack = () => selectTrack((trackIndex - 1 + trackCount) % trackCount);
  const nextTrack = () => selectTrack((trackIndex + 1) % trackCount);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`cassette-dialog${nightDrive ? ' cassette-dialog--playing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cassette-heading"
        ref={dialogRef}
      >
        <header className="dialog-heading">
          <div>
            <span className="dialog-kicker">
              OPEN WHEN · {formatNumber(cassetteIndex + 1)} / {formatNumber(cassetteCount)}
              {' · SIDE A / TRACK '}{formatNumber(trackIndex + 1)}
            </span>
            <h2 id="cassette-heading">{cassette.prompt}</h2>
          </div>
          <button className="close-button" type="button" onClick={onClose} ref={closeRef} aria-label="Close cassette">×</button>
        </header>

        <div className="dialog-content" ref={contentRef}>
          <article className="paper-note" key={`${cassette.id}-${trackIndex}`} aria-label="Track message">
            <div className="paper-note-meta">
              {track.label && <span className="handwritten-label">{track.label}</span>}
              <span>FOR {recipient.toUpperCase()} · SIDE A</span>
            </div>
            <h3>{track.title}</h3>
            {track.artist && <p className="note-artist">{track.artist}</p>}
            <p className="note-message">{track.message}</p>
          </article>

          <section className="player-column" aria-label="Cassette player">
            <div className="flight-status">
              <span>IN-FLIGHT ENTERTAINMENT</span>
              <span>GATE 01 <i /> SIDE A</span>
            </div>
            <div className="night-drive-window" aria-hidden="true">
              <span className="road-horizon" />
              <span className="road-light road-light--one" />
              <span className="road-light road-light--two" />
              <span className="road-light road-light--three" />
            </div>
            <SpotifyPlayback
              track={track}
              sessionKey={cassette.id}
              onPlaybackChange={setNightDrive}
              onPrevious={previousTrack}
              onNext={nextTrack}
            />
          </section>

          <div className="tracklist">
            <div className="tracklist-heading">
              <span>THE TRACKLIST</span>
              <span>{formatNumber(trackCount)} TRACKS</span>
            </div>
            <ol>
              {tracks.map((item, index) => (
                <li key={`${item.title}-${index}`}>
                  <button
                    type="button"
                    className={index === trackIndex ? 'track-row track-row--active' : 'track-row'}
                    onClick={() => selectTrack(index)}
                    aria-current={index === trackIndex ? 'true' : undefined}
                  >
                    <span className="track-number">{formatNumber(index + 1)}</span>
                    <span className="track-row-copy">
                      <strong>{item.title}</strong>
                      {(item.artist || item.label) && <small>{item.artist || item.label}</small>}
                    </span>
                    <span className="track-row-mark" aria-hidden="true">{index === trackIndex ? 'ON' : 'PLAY'}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <footer className="dialog-footer">
          <span>{recipient.toUpperCase()}'S MIX · NO SKIPS, ALL HEART</span>
        </footer>
      </section>
    </div>
  );
}

function WelcomeDialog({ message, recipient, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  useDialogBehavior(dialogRef, closeRef, onClose);

  return (
    <div
      className="dialog-backdrop welcome-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="welcome-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        ref={dialogRef}
      >
        <button className="close-button" type="button" onClick={onClose} ref={closeRef} aria-label="Close welcome message">×</button>
        <div className="dialog-kicker">A MESSAGE BEFORE THE MIX</div>
        <h2 id="welcome-title">{message.heading}</h2>
        <p className="welcome-recipient">FOR {recipient}</p>
        <p className="welcome-copy">{message.text}</p>
        <button className="unlock-button" type="button" onClick={onClose}>GO TO THE CASES <span aria-hidden="true">→</span></button>
      </section>
    </div>
  );
}

function App() {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [activeCassetteId, setActiveCassetteId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function loadLetters() {
      try {
        const response = await fetch('/api/letters');
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'The letters could not be loaded.');
        }
        if (!Array.isArray(result.cassettes) || !result.welcomeMessage?.text) {
          throw new Error('The letter response is incomplete.');
        }
        if (!cancelled) {
          setContent(result);
          setWelcomeOpen(true);
        }
      } catch (requestError) {
        console.error('The letters could not be loaded.', requestError);
        if (!cancelled) setError('Could not load the letters. Please refresh and try again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadLetters();
    return () => {
      cancelled = true;
    };
  }, []);

  function openCassette(cassette) {
    if (cassette.locked || !cassette.tracks?.length) return;
    setActiveCassetteId(cassette.id);
  }

  function dismissWelcome() {
    setWelcomeOpen(false);
  }

  if (!content) {
    return (
      <main className="site-shell load-screen">
        {loading
          ? <p role="status">OPEN WHEN · TUNING IN</p>
          : <p role="alert">{error || 'The letters are unavailable.'}</p>}
      </main>
    );
  }

  const activeCassette = content.cassettes.find((cassette) => cassette.id === activeCassetteId);
  const activeCassetteIndex = content.cassettes.findIndex((cassette) => cassette.id === activeCassetteId);
  return (
    <main className="site-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Open When home">OPEN WHEN<span> / 01</span></a>
        <span className="header-signal">A MIX IN LETTERS · SIDE A</span>
      </header>

      <section className="intro" id="top">
        <div className="intro-copy">
          <p className="eyebrow">A LITTLE BOX OF FEELINGS <span>·</span> MADE FOR {content.recipient.toUpperCase()}</p>
          <h1>For <span>{content.recipient}</span><i>.</i></h1>
          <p className="intro-subtitle">A letter for the moment you need one.</p>
        </div>
        <aside className="boarding-card" aria-label={`Boarding pass for ${content.recipient}`}>
          <div className="boarding-card-top"><span>OPEN WHEN AIR</span><span>OW—01</span></div>
          <div className="boarding-route">
            <span>FROM</span><strong>HERE</strong>
            <span className="route-line" aria-hidden="true" />
            <span>TO</span><strong>YOU</strong>
          </div>
          <div className="boarding-card-bottom"><span>BOARDING · ANYTIME</span><span>SEAT 01A</span></div>
        </aside>
      </section>

      <section className="shelf-section" aria-labelledby="shelf-heading">
        <div className="shelf-heading-row">
          <div>
            <p className="section-label">SIDE A <span>—</span> THE FIRST PRESSING</p>
            <h2 id="shelf-heading">Pick a feeling.</h2>
          </div>
        </div>

        <div className="shelf-rail" aria-label="Letters on the shelf">
          <div className="shelf">
            {content.cassettes.map((cassette, index) => (
              <CassetteCard
                key={cassette.id}
                cassette={cassette}
                index={index}
                cassetteCount={content.cassettes.length}
                onOpen={openCassette}
                recipient={content.recipient.toUpperCase()}
              />
            ))}
          </div>
          <div className="shelf-lip" aria-hidden="true"><span /></div>
        </div>
        <p className="shelf-instruction"><span /> Slide along the shelf, then pick the case you need.</p>
      </section>

      <footer className="site-footer">
        <span>PRESS PLAY WHENEVER YOU NEED ME</span>
        <span>COMPILED WITH LOVE · {content.recipient.toUpperCase()}'S MIX</span>
      </footer>

      {welcomeOpen && (
        <WelcomeDialog
          message={content.welcomeMessage}
          recipient={content.recipient}
          onClose={dismissWelcome}
        />
      )}
      {activeCassette && !activeCassette.locked && (
        <CassetteDialog
          cassette={activeCassette}
          cassetteIndex={activeCassetteIndex}
          cassetteCount={content.cassettes.length}
          recipient={content.recipient}
          onClose={() => setActiveCassetteId(null)}
        />
      )}
    </main>
  );
}

const root = import.meta.hot?.data.root || createRoot(document.getElementById('root'));
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(<App />);
