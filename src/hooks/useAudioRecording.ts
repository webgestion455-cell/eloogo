import { useCallback, useEffect, useRef, useState } from "react";

export function useAudioRecording(onRecorded: (file: File) => void, onError: () => void) {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const onRecordedRef = useRef(onRecorded);
  const onErrorRef = useRef(onError);
  useEffect(() => { onRecordedRef.current = onRecorded; }, [onRecorded]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const startRecording = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onErrorRef.current();
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      streamRef.current = stream;
      chunksRef.current = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setIsRecording(false);
        onErrorRef.current();
      };
      recorder.onstop = () => {
        const originalType = recorder.mimeType || chunksRef.current[0]?.type || "audio/webm";
        const normalizedType = originalType.includes("ogg") ? "audio/ogg" : originalType.includes("mp4") ? "audio/mp4" : "audio/webm";
        const extension = normalizedType === "audio/ogg" ? "ogg" : normalizedType === "audio/mp4" ? "m4a" : "webm";
        const blob = new Blob(chunksRef.current, { type: normalizedType });
        if (blob.size > 0) onRecordedRef.current(new File([blob], `message-audio-${Date.now()}.${extension}`, { type: normalizedType }));
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        chunksRef.current = [];
        setIsRecording(false);
      };
      recorder.start(250);
      setIsRecording(true);
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setIsRecording(false);
      onErrorRef.current();
    }
  }, []);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return { isRecording, startRecording, stopRecording };
}
