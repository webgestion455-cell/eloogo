import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Mode = "audio" | "video";
type CallSignal =
  | { kind: "offer" | "answer"; from: string; to: string; callId: string; mode: Mode; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; from: string; to: string; callId: string; candidate: RTCIceCandidateInit }
  | { kind: "hangup"; from: string; to: string; callId: string };

type Status = "idle" | "incoming" | "calling" | "connected";

export function ConversationCallControls({ tenantId, conversationId, userId, peerUserId, conversationType }: {
  tenantId: string; conversationId: string; userId: string; peerUserId: string | null;
  conversationType: "internal_direct" | "internal_group";
}) {
  const [channelReady, setChannelReady] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [mode, setMode] = useState<Mode>("audio");
  const [incoming, setIncoming] = useState<CallSignal | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string | null>(null);
  const remoteUserRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const outgoingCallRef = useRef(false);

  const sendSignal = useCallback((signal: CallSignal) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({ type: "broadcast", event: "signal", payload: signal });
  }, []);

  const stopCall = useCallback((notifyPeer = true) => {
    const callId = callIdRef.current;
    const remoteUserId = remoteUserRef.current;
    if (notifyPeer && callId && remoteUserId) {
      sendSignal({ kind: "hangup", from: userId, to: remoteUserId, callId });
    }
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setIncoming(null);
    setStatus("idle");
    callIdRef.current = null;
    remoteUserRef.current = null;
    outgoingCallRef.current = false;
    pendingIceRef.current = [];
    setErrorText(null);
  }, [sendSignal, userId]);

  const makePeer = useCallback((stream: MediaStream, callId: string, remoteUserId: string) => {
    const peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    peer.onicecandidate = (event) => {
      if (event.candidate) sendSignal({
        kind: "ice", from: userId, to: remoteUserId, callId, candidate: event.candidate.toJSON(),
      });
    };
    peer.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      setRemoteStream(stream);
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        setStatus("connected");
        setErrorText(null);
      } else if (peer.connectionState === "failed") {
        setErrorText("L’appel n’a pas pu établir une connexion réseau. Réessayez ou utilisez un autre réseau.");
      };
    };
    peerRef.current = peer;
    return peer;
  }, [sendSignal, userId]);

  const flushIce = useCallback(async (peer: RTCPeerConnection) => {
    const pending = pendingIceRef.current.splice(0);
    for (const candidate of pending) {
      try { await peer.addIceCandidate(candidate); } catch { /* Ignore stale ICE from an ended call. */ }
    }
  }, []);

  useEffect(() => {
    const topic = `eloogo-call:${tenantId}:${conversationId}`;
    let alive = true;
    const channel = supabase.channel(topic, { config: { private: true, broadcast: { self: false } } });
    channelRef.current = channel;
    channel.on("broadcast", { event: "signal" }, ({ payload }) => {
      const signal = payload as CallSignal;
      if (!alive || !signal || signal.from === userId || signal.to !== userId) return;
      if (signal.kind === "offer") {
        if (peerRef.current || callIdRef.current) return;
        callIdRef.current = signal.callId;
        remoteUserRef.current = signal.from;
        setMode(signal.mode);
        setIncoming(signal);
        setStatus("incoming");
        return;
      }
      if (signal.callId !== callIdRef.current) return;
      if (signal.kind === "hangup") {
        stopCall(false);
        toast("L’autre participant a terminé l’appel.");
        return;
      }
      const peer = peerRef.current;
      if (signal.kind === "answer") {
        if (!peer) return;
        void peer.setRemoteDescription(signal.sdp)
          .then(() => flushIce(peer))
          .catch(() => setErrorText("La négociation de l’appel a échoué. Réessayez."));
      } else if (signal.kind === "ice") {
        // ICE candidates can arrive before the callee accepts and creates its RTCPeerConnection.
        // Queue them until a peer exists and its remote description is installed.
        if (peer?.remoteDescription) void peer.addIceCandidate(signal.candidate).catch(() => {});
        else pendingIceRef.current.push(signal.candidate);
      }
    });
    channel.subscribe((state) => {
      if (!alive) return;
      setChannelReady(state === "SUBSCRIBED");
      if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
        setErrorText("La signalisation d’appel est indisponible. Vérifiez votre connexion.");
      }
    });
    return () => {
      alive = false;
      setChannelReady(false);
      stopCall(false);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [tenantId, conversationId, userId, flushIce, stopCall]);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = mode === "video" ? remoteStream : null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = mode === "audio" ? remoteStream : null;
  }, [localStream, remoteStream, mode, status]);

  // Audible incoming-call alert while this conversation is open. The user can silence it
  // by accepting or rejecting; browsers that block autoplay still show the incoming-call UI.
  useEffect(() => {
    if (status !== "incoming") return;
    let context: AudioContext | null = null;
    let oscillator: OscillatorNode | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    try {
      context = new AudioContext();
      oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 440;
      gain.gain.value = 0;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      void context.resume().catch(() => {});
      let audible = false;
      interval = setInterval(() => {
        audible = !audible;
        if (context && context.state === "running") {
          gain.gain.setTargetAtTime(audible ? 0.055 : 0, context.currentTime, 0.025);
        }
        if (audible && typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([180, 90, 180]);
        }
      }, 650);
    } catch {
      // The visible incoming-call banner remains available when audio is blocked or unsupported.
    }
    return () => {
      if (interval) clearInterval(interval);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(0);
      try { oscillator?.stop(); } catch { /* already stopped */ }
      if (context && context.state !== "closed") void context.close().catch(() => {});
    };
  }, [status]);

  // Report unanswered incoming calls in the active UI and release the call state.
  // The caller has its own timeout; this local notice is not a persistent call-history record.
  useEffect(() => {
    if (status !== "incoming") return;
    const timeout = setTimeout(() => {
      if (status === "incoming") {
        toast("Appel manqué.");
        stopCall(false);
      }
    }, 45_000);
    return () => clearTimeout(timeout);
  }, [status, stopCall]);

  // Do not leave callers in a false "calling" state indefinitely.
  useEffect(() => {
    if (status !== "calling" || !outgoingCallRef.current) return;
    const timeout = setTimeout(() => {
      if (status === "calling" && outgoingCallRef.current) {
        toast("Pas de réponse — appel manqué.");
        stopCall(true);
      }
    }, 45_000);
    return () => clearTimeout(timeout);
  }, [status, stopCall]);

  async function startCall(nextMode: Mode) {
    if (!channelReady || !peerUserId || status !== "idle") return;
    setErrorText(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: nextMode === "video" });
      const callId = crypto.randomUUID();
      outgoingCallRef.current = true;
      callIdRef.current = callId;
      remoteUserRef.current = peerUserId;
      setMode(nextMode);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMuted(false);
      const peer = makePeer(stream, callId, peerUserId);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const sdp = peer.localDescription;
      if (!sdp) throw new Error("offer_unavailable");
      setStatus("calling");
      sendSignal({ kind: "offer", from: userId, to: peerUserId, callId, mode: nextMode, sdp: { type: sdp.type, sdp: sdp.sdp } });
    } catch {
      stopCall(false);
      setErrorText("Impossible de démarrer l’appel. Autorisez le micro/la caméra et vérifiez que le site utilise HTTPS.");
    }
  }

  async function acceptCall() {
    if (!incoming || incoming.kind !== "offer") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: incoming.mode === "video" });
      outgoingCallRef.current = false;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMuted(false);
      const peer = makePeer(stream, incoming.callId, incoming.from);
      await peer.setRemoteDescription(incoming.sdp);
      await flushIce(peer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      const sdp = peer.localDescription;
      if (!sdp) throw new Error("answer_unavailable");
      sendSignal({ kind: "answer", from: userId, to: incoming.from, callId: incoming.callId, mode: incoming.mode, sdp: { type: sdp.type, sdp: sdp.sdp } });
      setStatus("calling");
      setIncoming(null);
    } catch {
      stopCall(false);
      setErrorText("Impossible de rejoindre l’appel. Vérifiez les autorisations du micro/de la caméra.");
    }
  }

  if (conversationType !== "internal_direct" || !peerUserId) {
    return <div className="border-b bg-muted/20 px-4 py-2 text-xs text-muted-foreground">Les appels audio/vidéo sont disponibles dans les conversations privées à deux personnes.</div>;
  }

  return (
    <div className="min-w-0 space-y-2 border-b bg-background px-3 py-3 sm:px-4">
      {status === "idle" && <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground">{channelReady ? "Appels privés sécurisés" : "Connexion à la signalisation…"}</span>
        <Button size="sm" variant="outline" disabled={!channelReady} onClick={() => void startCall("audio")}><Phone className="mr-1 h-4 w-4" />Audio</Button>
        <Button size="sm" variant="outline" disabled={!channelReady} onClick={() => void startCall("video")}><Video className="mr-1 h-4 w-4" />Vidéo</Button>
      </div>}
      {status === "incoming" && <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <span className="min-w-0 flex-1 text-sm font-semibold leading-snug">Appel {mode === "video" ? "vidéo" : "audio"} entrant</span>
        <Button size="sm" onClick={() => void acceptCall()}><Phone className="mr-1 h-4 w-4" />Accepter</Button>
        <Button size="sm" variant="outline" onClick={() => stopCall(true)}><PhoneOff className="mr-1 h-4 w-4" />Refuser</Button>
      </div>}
      {(status === "calling" || status === "connected") && <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-muted/20 p-2 sm:p-3">
        <span className="min-w-0 flex-1 text-xs font-semibold leading-relaxed">{status === "connected" ? "Appel connecté" : "Appel en cours de connexion…"}</span>
        {mode === "video" && <div className="relative order-last aspect-video w-full max-w-2xl overflow-hidden rounded-xl bg-black"><video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 h-full w-full object-contain" /><video ref={localVideoRef} autoPlay muted playsInline className="absolute bottom-2 right-2 h-16 w-24 rounded-lg border border-white/30 bg-black object-cover shadow-lg sm:h-24 sm:w-32" /></div>}
        {mode === "audio" && <audio ref={remoteAudioRef} autoPlay className="hidden" />}
        <Button size="sm" className="max-w-full" variant={muted ? "destructive" : "outline"} onClick={() => { const next = !muted; localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; }); setMuted(next); }} aria-label={muted ? "Activer le microphone" : "Couper le microphone"}>{muted ? <MicOff className="mr-1 h-4 w-4" /> : <Mic className="mr-1 h-4 w-4" />}{muted ? "Micro coupé" : "Micro"}</Button>
        <Button size="sm" className="shrink-0" variant="destructive" onClick={() => stopCall(true)}><PhoneOff className="mr-1 h-4 w-4" />Terminer</Button>
      </div>}
      {errorText && <div role="alert" className="flex min-w-0 items-start gap-2 break-words text-xs leading-relaxed text-destructive"><MicOff className="h-3.5 w-3.5 shrink-0" />{errorText}</div>}
      {status === "idle" && errorText && <Button size="sm" variant="ghost" onClick={() => setErrorText(null)}>Fermer</Button>}
    </div>
  );
}
