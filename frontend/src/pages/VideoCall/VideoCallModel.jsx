import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FaCommentDots,
  FaDesktop,
  FaMicrophone,
  FaMicrophoneSlash,
  FaPhoneAlt,
  FaPhoneSlash,
  FaRedoAlt,
  FaTimes,
  FaVideo,
  FaVideoSlash,
} from "react-icons/fa";
import { toast } from "react-toastify";
import useVideoCallStore from "../../store/videoCallStore";
import useUserStore from "../../store/useUserStore";
import { getIceServersApi } from "../../services/user.service";
import {
  startIncomingRingtone,
  startOutgoingDialTone,
  stopCallTones,
} from "../../utils/callTones";

const FALLBACK_RTC_CONFIGURATION = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

let cachedClientIceConfig = null; // { config, hasTurn, expiresAt }

const resolveRtcConfiguration = async () => {
  const now = Date.now();
  if (cachedClientIceConfig && cachedClientIceConfig.expiresAt > now) {
    return cachedClientIceConfig;
  }

  try {
    const res = await Promise.race([
      getIceServersApi(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("ICE fetch timeout")), 3500),
      ),
    ]);
    const servers = res?.data?.iceServers;
    if (Array.isArray(servers) && servers.length > 0) {
      const ttlMs = Math.min(30 * 60 * 1000, ((res?.data?.ttl || 1800) * 1000) / 2);
      cachedClientIceConfig = {
        config: { iceServers: servers, iceCandidatePoolSize: 4 },
        hasTurn: Boolean(res?.data?.hasTurn),
        expiresAt: now + Math.max(60 * 1000, ttlMs),
      };
      return cachedClientIceConfig;
    }
  } catch (err) {
    console.warn("Could not fetch TURN servers, using STUN fallback:", err?.message);
  }

  return { config: FALLBACK_RTC_CONFIGURATION, hasTurn: false };
};

const formatDuration = (seconds) => {
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
};

const VideoCallModel = ({ socket }) => {
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingOfferRef = useRef(null);
  const iceRestartedRef = useRef(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [connectionRoute, setConnectionRoute] = useState(null); // "p2p" | "relay" | null

  const {
    currentCall,
    incomingCall,
    isCallActive,
    callType,
    localStream,
    remoteStream,
    screenStream,
    isVideoEnabled,
    isAudioEnabled,
    isScreenSharing,
    peerConnection,
    isCallModalOpen,
    callStatus,
    setCurrentCall,
    endCall,
    setCallStatus,
    setCallActive,
    setLocalStream,
    setRemoteStream,
    setScreenSharing,
    setPeerConnection,
    addIceCandidate,
    processQueuedIceCandidates,
    toggleVideo,
    toggleAudio,
    clearIncomingCall,
  } = useVideoCallStore();

  const { user } = useUserStore();

  // Live call duration timer & active WebRTC route telemetry (P2P Direct vs TURN Relay)
  useEffect(() => {
    if (callStatus !== "connected") {
      setCallSeconds(0);
      setConnectionRoute(null);
      return;
    }
    const timer = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);

    const inspectActiveRoute = async () => {
      const pc = useVideoCallStore.getState().peerConnection;
      if (!pc || typeof pc.getStats !== "function") return;
      try {
        const stats = await pc.getStats();
        let selectedPair = null;
        stats.forEach((report) => {
          if (
            report.type === "candidate-pair" &&
            (report.selected || report.nominated) &&
            report.state === "succeeded"
          ) {
            selectedPair = report;
          }
        });
        if (!selectedPair) return;
        const localCand = stats.get(selectedPair.localCandidateId);
        const remoteCand = stats.get(selectedPair.remoteCandidateId);
        const isRelay =
          localCand?.candidateType === "relay" ||
          remoteCand?.candidateType === "relay";
        setConnectionRoute(isRelay ? "relay" : "p2p");
      } catch {
        // ignore telemetry errors
      }
    };

    const statsTimer = setTimeout(inspectActiveRoute, 1200);
    const statsPoll = setInterval(inspectActiveRoute, 5000);

    return () => {
      clearInterval(timer);
      clearTimeout(statsTimer);
      clearInterval(statsPoll);
    };
  }, [callStatus]);

  // Memoize display user info
  const displayInfo = useMemo(() => {
    if (incomingCall && !isCallActive) {
      return {
        name: incomingCall.callerName,
        avatar: incomingCall.callerAvatar,
      };
    } else if (currentCall) {
      return {
        name: currentCall.participantName,
        avatar: currentCall.participantAvatar,
      };
    }
    return null;
  }, [incomingCall, currentCall, isCallActive]);

  // Connection detection
  useEffect(() => {
    if (peerConnection && remoteStream) {
      setCallStatus("connected");
      setCallActive(true);
    }
  }, [peerConnection, remoteStream, setCallStatus, setCallActive]);

  // Synthesized incoming ringtone & outgoing dial tone (respects Settings sound toggle)
  useEffect(() => {
    if (incomingCall && !isCallActive && callStatus === "ringing") {
      startIncomingRingtone();
    } else if (isCallModalOpen && callStatus === "calling") {
      startOutgoingDialTone();
    } else {
      stopCallTones();
    }
    return () => {
      stopCallTones();
    };
  }, [incomingCall, isCallActive, callStatus, isCallModalOpen]);

  // Bind local stream (shows screen share stream in PiP while sharing)
  useEffect(() => {
    const previewStream =
      isScreenSharing && screenStream ? screenStream : localStream;
    if (previewStream && localVideoRef.current) {
      localVideoRef.current.srcObject = previewStream;
      localVideoRef.current.play?.().catch(() => {});
    }
  }, [localStream, screenStream, isScreenSharing]);

  const stopScreenShare = useCallback(async () => {
    const {
      screenStream: currentScreen,
      localStream: camStream,
      peerConnection: pc,
    } = useVideoCallStore.getState();

    if (currentScreen) {
      currentScreen.getTracks().forEach((t) => t.stop());
    }

    if (pc && camStream) {
      const cameraTrack = camStream.getVideoTracks()[0];
      const videoSender = pc
        .getSenders()
        .find((sender) => sender.track?.kind === "video");
      if (videoSender && cameraTrack) {
        try {
          await videoSender.replaceTrack(cameraTrack);
        } catch (err) {
          console.error("Failed to restore camera track:", err);
        }
      }
    }

    setScreenSharing(false, null);
  }, [setScreenSharing]);

  const handleToggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("Screen sharing is not supported in this browser");
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      if (peerConnection) {
        const videoSender = peerConnection
          .getSenders()
          .find((sender) => sender.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        }
      }

      screenTrack.onended = () => {
        stopScreenShare();
      };

      setScreenSharing(true, displayStream);
    } catch (error) {
      if (error?.name !== "AbortError" && error?.name !== "NotAllowedError") {
        toast.error("Could not start screen sharing");
      }
    }
  }, [isScreenSharing, peerConnection, setScreenSharing, stopScreenShare]);

  // Bind remote stream to BOTH muted video (for visuals) and always-mounted audio (for reliable mobile playback)
  useEffect(() => {
    if (!remoteStream) return;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play?.().catch(() => {});
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play?.().catch(() => {});
    }
  }, [remoteStream, callType, callStatus]);

  const handleEndCall = useCallback(() => {
    const { currentCall: activeCall, incomingCall: incCall } =
      useVideoCallStore.getState();
    const participantId = activeCall?.participantId || incCall?.callerId;
    const callId = activeCall?.callId || incCall?.callId;

    pendingOfferRef.current = null;
    remoteStreamRef.current = null;

    if (participantId && callId && socket) {
      socket.emit("end_call", {
        callId,
        participantId,
      });
    }

    endCall();
  }, [socket, endCall]);

  // Initialize media stream with mobile-friendly constraints & graceful camera/mic fallbacks
  const initialzeMedia = useCallback(
    async (video = true) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.warning(
          "Camera/mic unavailable on insecure HTTP. Use HTTPS (forwarded port) or localhost — joining receive-only.",
        );
        return null;
      }

      if (video) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: true,
          });
          setLocalStream(stream);
          return stream;
        } catch (videoErr) {
          console.warn(
            "Video + audio capture failed, falling back to audio-only:",
            videoErr?.name,
          );
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            toast.info("Camera unavailable — continuing with microphone only.");
            setLocalStream(audioOnly);
            return audioOnly;
          } catch (audioErr) {
            console.warn(
              "Audio capture also unavailable, continuing receive-only:",
              audioErr?.name,
            );
            toast.warning(
              "Microphone/camera blocked or missing — continuing in listen-only mode.",
            );
            return null;
          }
        }
      }

      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: true,
        });
        setLocalStream(audioStream);
        return audioStream;
      } catch (audioErr) {
        console.warn(
          "Audio capture unavailable, continuing receive-only:",
          audioErr?.name,
        );
        toast.warning(
          "Microphone blocked or missing — continuing in listen-only mode.",
        );
        return null;
      }
    },
    [setLocalStream],
  );

  // Create peer connection with dynamic STUN + TURN servers & ICE restart recovery
  const createPeerConnection = useCallback(
    (stream, role, rtcConfig = FALLBACK_RTC_CONFIGURATION, wantVideo = true) => {
      iceRestartedRef.current = false;
      remoteStreamRef.current = new MediaStream();
      const pc = new RTCPeerConnection(rtcConfig);

      if (stream && stream.getTracks().length > 0) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
        // If video call fell back to audio-only, still receive remote video
        if (wantVideo && stream.getVideoTracks().length === 0) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      } else {
        // Receive-only fallback when device has no mic/camera
        pc.addTransceiver("audio", { direction: "recvonly" });
        if (wantVideo) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          const { currentCall: activeCall, incomingCall: incCall } =
            useVideoCallStore.getState();
          const participantId = activeCall?.participantId || incCall?.callerId;
          const callId = activeCall?.callId || incCall?.callId;

          if (participantId && callId) {
            socket.emit("webrtc_ice_candidate", {
              candidate: event.candidate,
              receiverId: participantId,
              callId,
            });
          }
        }
      };

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          remoteStreamRef.current = event.streams[0];
          setRemoteStream(event.streams[0]);
        } else if (event.track) {
          if (!remoteStreamRef.current) {
            remoteStreamRef.current = new MediaStream();
          }
          if (
            !remoteStreamRef.current
              .getTracks()
              .some((t) => t.id === event.track.id)
          ) {
            remoteStreamRef.current.addTrack(event.track);
          }
          setRemoteStream(new MediaStream(remoteStreamRef.current.getTracks()));
        }
      };

      pc.oniceconnectionstatechange = async () => {
        if (
          pc.iceConnectionState === "failed" &&
          role === "CALLER" &&
          !iceRestartedRef.current &&
          socket
        ) {
          iceRestartedRef.current = true;
          try {
            const restartOffer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(restartOffer);
            const { currentCall: activeCall } = useVideoCallStore.getState();
            const participantId = activeCall?.participantId;
            const callId = activeCall?.callId;
            if (participantId && callId) {
              socket.emit("webrtc_offer", {
                offer: restartOffer,
                receiverId: participantId,
                callId,
              });
            }
          } catch (restartErr) {
            console.error("ICE restart failed:", restartErr);
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setCallStatus("connected");
          setCallActive(true);
        } else if (pc.connectionState === "failed") {
          setCallStatus("failed");
          setTimeout(handleEndCall, 2000);
        }
      };

      setPeerConnection(pc);
      return pc;
    },
    [
      socket,
      setRemoteStream,
      setCallStatus,
      setCallActive,
      handleEndCall,
      setPeerConnection,
    ],
  );

  // Process a received WebRTC offer safely against the active peerConnection
  const processIncomingOffer = useCallback(
    async ({ offer, senderId, callId }) => {
      const { peerConnection: pc, currentCall: activeCall, incomingCall: incCall } =
        useVideoCallStore.getState();
      if (!pc || pc.signalingState === "closed") {
        // Buffer offer if it arrived slightly before receiver's PC finished initializing
        pendingOfferRef.current = { offer, senderId, callId };
        return;
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await processQueuedIceCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const targetId =
          senderId || activeCall?.participantId || incCall?.callerId;
        if (targetId && socket) {
          socket.emit("webrtc_answer", {
            answer,
            receiverId: targetId,
            callId,
          });
        }
      } catch (error) {
        console.error("Receiver offer error", error);
      }
    },
    [processQueuedIceCandidates, socket],
  );

  // Caller: Initialize call after acceptance
  const initializeCallerCall = useCallback(async () => {
    try {
      const { currentCall: activeCall, callType: activeType } =
        useVideoCallStore.getState();
      if (!activeCall) return;

      const wantVideo = activeType === "video";
      setCallStatus("connecting");
      const [stream, iceInfo] = await Promise.all([
        initialzeMedia(wantVideo),
        resolveRtcConfiguration(),
      ]);
      const pc = createPeerConnection(stream, "CALLER", iceInfo.config, wantVideo);

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: wantVideo,
      });

      await pc.setLocalDescription(offer);

      socket.emit("webrtc_offer", {
        offer,
        receiverId: activeCall.participantId,
        callId: activeCall.callId,
      });
    } catch (error) {
      console.error("Caller Error", error);
      setCallStatus("failed");
      setTimeout(handleEndCall, 2000);
    }
  }, [
    setCallStatus,
    initialzeMedia,
    createPeerConnection,
    socket,
    handleEndCall,
  ]);

  // Receiver: Answer call
  const handleAnswerCall = async () => {
    const inc = useVideoCallStore.getState().incomingCall;
    const activeType = useVideoCallStore.getState().callType;
    if (!inc) return;

    try {
      const wantVideo = activeType === "video";
      setCallStatus("connecting");

      // Set currentCall BEFORE emitting accept_call so ICE candidates always know participantId & callId
      setCurrentCall({
        callId: inc.callId,
        participantId: inc.callerId,
        participantName: inc.callerName,
        participantAvatar: inc.callerAvatar,
      });

      const [stream, iceInfo] = await Promise.all([
        initialzeMedia(wantVideo),
        resolveRtcConfiguration(),
      ]);
      createPeerConnection(stream, "RECEIVER", iceInfo.config, wantVideo);

      clearIncomingCall();

      socket.emit("accept_call", {
        callerId: inc.callerId,
        callId: inc.callId,
        receiverInfo: {
          username: user?.username,
          profilePicture: user?.profilePicture,
        },
      });

      // If an offer arrived right before PC creation completed, process it now
      if (pendingOfferRef.current) {
        const buffered = pendingOfferRef.current;
        pendingOfferRef.current = null;
        await processIncomingOffer(buffered);
      }
    } catch (error) {
      console.error("Receiver Error:", error);
      toast.error("Could not connect call");
      handleEndCall();
    }
  };

  // Receiver: Reject call
  const handleRejectCall = () => {
    const inc = useVideoCallStore.getState().incomingCall;
    if (inc && socket) {
      socket.emit("reject_call", {
        callerId: inc.callerId,
        callId: inc.callId,
      });
    }
    pendingOfferRef.current = null;
    remoteStreamRef.current = null;
    endCall();
  };

  // Socket event listeners (reads fresh Zustand state so handlers never drop mid-call offers/ICE)
  useEffect(() => {
    if (!socket) return;

    const handleCallAccepted = () => {
      const { currentCall: activeCall } = useVideoCallStore.getState();
      if (activeCall) {
        setTimeout(() => {
          initializeCallerCall();
        }, 250);
      }
    };

    const handleCallRejected = () => {
      pendingOfferRef.current = null;
      setCallStatus("rejected");
    };

    const handleCallEnded = ({ callId } = {}) => {
      const { currentCall: activeCall, incomingCall: incCall } =
        useVideoCallStore.getState();
      const activeId = activeCall?.callId || incCall?.callId;
      if (callId && activeId && callId !== activeId) return;
      pendingOfferRef.current = null;
      remoteStreamRef.current = null;
      endCall();
    };

    const handleWebRTCOffer = async (payload) => {
      await processIncomingOffer(payload);
    };

    const handleWebRTCAnswer = async ({ answer }) => {
      const { peerConnection: pc } = useVideoCallStore.getState();
      if (!pc || pc.signalingState === "closed") return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await processQueuedIceCandidates();
      } catch (error) {
        console.error("Caller answer error", error);
      }
    };

    const handleWebRTCIceCandidates = async ({ candidate }) => {
      if (!candidate) return;
      const { peerConnection: pc } = useVideoCallStore.getState();
      if (pc && pc.signalingState !== "closed" && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
          console.log("ICE candidate error", error);
        }
      } else {
        // Queue candidates even if peerConnection is still initializing
        addIceCandidate(candidate);
      }
    };

    socket.on("call_accepted", handleCallAccepted);
    socket.on("call_rejected", handleCallRejected);
    socket.on("call_ended", handleCallEnded);
    socket.on("webrtc_offer", handleWebRTCOffer);
    socket.on("webrtc_answer", handleWebRTCAnswer);
    socket.on("webrtc_ice_candidate", handleWebRTCIceCandidates);

    return () => {
      socket.off("call_accepted", handleCallAccepted);
      socket.off("call_rejected", handleCallRejected);
      socket.off("call_ended", handleCallEnded);
      socket.off("webrtc_offer", handleWebRTCOffer);
      socket.off("webrtc_answer", handleWebRTCAnswer);
      socket.off("webrtc_ice_candidate", handleWebRTCIceCandidates);
    };
  }, [
    socket,
    addIceCandidate,
    endCall,
    initializeCallerCall,
    processIncomingOffer,
    processQueuedIceCandidates,
    setCallStatus,
  ]);

  if (!isCallModalOpen && !incomingCall) return null;

  const isUnavailableState = ["offline", "no_answer", "rejected", "failed"].includes(
    callStatus,
  );

  const shouldShowActiveCall =
    !isUnavailableState &&
    (isCallActive || callStatus === "calling" || callStatus === "connecting");

  const handleCallAgain = () => {
    if (!currentCall) return;
    const { initiateCall } = useVideoCallStore.getState();
    if (initiateCall) {
      initiateCall(
        currentCall.participantId,
        currentCall.participantName,
        currentCall.participantAvatar,
        callType || "video",
      );
    }
  };

  const unavailableMeta =
    callStatus === "offline"
      ? {
          badge: "Offline",
          badgeColor: "bg-slate-500/25 text-slate-200 border-slate-400/30",
          dotColor: "bg-slate-400",
          title: `${displayInfo?.name || "User"} is offline`,
          subtitle:
            "They aren't connected to Aurora right now. You can try calling again or leave a quick message.",
        }
      : callStatus === "no_answer"
        ? {
            badge: "No Answer",
            badgeColor: "bg-amber-500/20 text-amber-200 border-amber-400/30",
            dotColor: "bg-amber-400",
            title: `${displayInfo?.name || "User"} didn't answer`,
            subtitle:
              "Your call rang out. Try again in a moment or send them a message.",
          }
        : callStatus === "rejected"
          ? {
              badge: "Call Declined",
              badgeColor: "bg-rose-500/20 text-rose-200 border-rose-400/30",
              dotColor: "bg-rose-400",
              title: `${displayInfo?.name || "User"} declined the call`,
              subtitle:
                "They may be busy right now. Drop a message and catch up later.",
            }
          : {
              badge: "Unavailable",
              badgeColor: "bg-rose-500/20 text-rose-200 border-rose-400/30",
              dotColor: "bg-rose-400",
              title: "Could not connect call",
              subtitle:
                "There was an issue reaching this contact. Please try again.",
            };

  // Modern compact glassmorphic popup when user is offline / no answer / declined
  if (isUnavailableState) {
    return (
      <div
        onClick={endCall}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-sm rounded-3xl overflow-hidden bg-gradient-to-b from-slate-900 via-indigo-950/80 to-slate-950 border border-white/15 shadow-2xl p-7 text-center text-white"
        >
          <button
            type="button"
            onClick={endCall}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 transition"
            title="Close"
          >
            <FaTimes className="w-3.5 h-3.5" />
          </button>

          {/* Avatar with status badge */}
          <div className="relative inline-block mb-4">
            <div className="w-24 h-24 rounded-full overflow-hidden ring-4 ring-white/15 shadow-xl mx-auto">
              <img
                src={displayInfo?.avatar}
                alt={displayInfo?.name}
                className="w-full h-full object-cover"
              />
            </div>
            <span
              className={`absolute bottom-1 right-1 w-5 h-5 rounded-full border-2 border-slate-900 flex items-center justify-center ${unavailableMeta.dotColor}`}
            />
          </div>

          {/* Status Pill */}
          <div className="flex justify-center mb-3">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border ${unavailableMeta.badgeColor}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${unavailableMeta.dotColor}`}
              />
              {unavailableMeta.badge}
            </span>
          </div>

          <h3 className="text-lg font-bold tracking-tight mb-1.5">
            {unavailableMeta.title}
          </h3>
          <p className="text-xs text-slate-300/85 leading-relaxed mb-6">
            {unavailableMeta.subtitle}
          </p>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCallAgain}
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 transition"
            >
              <FaRedoAlt className="w-3 h-3" /> Call Again
            </button>
            <button
              type="button"
              onClick={endCall}
              className="flex-1 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-2 border border-white/10 transition"
            >
              <FaCommentDots className="w-3.5 h-3.5" /> Message
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-2 sm:p-4">
      <div className="relative w-full h-[92dvh] sm:h-[85vh] max-w-4xl rounded-2xl sm:rounded-3xl overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950/80 to-slate-900 border border-white/10 shadow-2xl">
        {/* Incoming Call UI */}
        {incomingCall && !isCallActive && (
          <div className="flex flex-col items-center justify-center h-full p-8 text-white">
            <div className="relative mb-6">
              <div className="absolute inset-0 rounded-full bg-indigo-500/30 animate-ping" />
              <div className="relative w-32 h-32 rounded-full overflow-hidden ring-4 ring-indigo-500/60 shadow-2xl">
                <img
                  src={displayInfo?.avatar}
                  alt={displayInfo?.name}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <h2 className="text-2xl font-bold mb-1">{displayInfo?.name}</h2>
            <p className="text-sm text-indigo-200 mb-10">
              Incoming {callType === "audio" ? "voice" : "video"} call on Aurora...
            </p>
            <div className="flex items-center gap-8">
              <button
                onClick={handleRejectCall}
                className="w-16 h-16 bg-rose-500 hover:bg-rose-600 rounded-full flex items-center justify-center text-white shadow-lg shadow-rose-500/30 transition transform hover:scale-105"
                title="Decline"
              >
                <FaPhoneSlash className="w-6 h-6" />
              </button>

              <button
                onClick={handleAnswerCall}
                className="w-16 h-16 bg-emerald-500 hover:bg-emerald-600 rounded-full flex items-center justify-center text-white shadow-lg shadow-emerald-500/30 transition transform hover:scale-105"
                title="Accept"
              >
                {callType === "audio" ? (
                  <FaPhoneAlt className="w-6 h-6" />
                ) : (
                  <FaVideo className="w-6 h-6" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Active Call UI */}
        {shouldShowActiveCall && (
          <div className="relative w-full h-full">
            {/* Always-mounted remote audio element so mobile voice & video calls never go silent */}
            <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

            {/* Remote Video Element (muted because remoteAudioRef plays the audio track) */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover bg-slate-900 ${
                callType === "video" && remoteStream ? "block" : "hidden"
              }`}
            />

            {/* Avatar / Audio Call Display */}
            {(!remoteStream || callType !== "video") && (
              <div className="w-full h-full flex items-center justify-center text-white">
                <div className="text-center">
                  <div className="relative inline-block mb-5">
                    {callStatus !== "connected" && (
                      <div className="absolute inset-0 rounded-full bg-indigo-500/30 animate-ping" />
                    )}
                    <div className="relative w-32 h-32 rounded-full overflow-hidden ring-4 ring-white/20 shadow-2xl">
                      <img
                        src={displayInfo?.avatar}
                        alt={displayInfo?.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                  <h3 className="text-2xl font-bold mb-1">
                    {displayInfo?.name}
                  </h3>
                  <p className="text-sm text-indigo-200">
                    {callStatus === "calling"
                      ? `Calling ${displayInfo?.name}...`
                      : callStatus === "connecting"
                        ? "Connecting..."
                        : callStatus === "connected"
                          ? formatDuration(callSeconds)
                          : callStatus === "failed"
                            ? "Connection failed"
                            : callStatus}
                  </p>
                </div>
              </div>
            )}

            {/* Local Video / Screen Share PiP */}
            {callType === "video" && (localStream || screenStream) && (
              <div className="absolute top-14 sm:top-4 right-3 sm:right-4 w-28 h-36 sm:w-52 sm:h-36 bg-slate-900 rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {isScreenSharing && (
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-emerald-500/90 text-white text-[10px] font-semibold shadow">
                    Your Screen
                  </span>
                )}
              </div>
            )}

            {/* Status & Timer Pill */}
            <div className="absolute top-4 left-4 flex items-center gap-2">
              <div className="px-4 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center gap-2 text-white text-xs font-medium">
                <span
                  className={`w-2 h-2 rounded-full ${
                    callStatus === "connected"
                      ? "bg-emerald-400"
                      : "bg-amber-400 animate-pulse"
                  }`}
                />
                <span>
                  {callStatus === "connected"
                    ? `Connected · ${formatDuration(callSeconds)}`
                    : callStatus}
                </span>
              </div>
              {callStatus === "connected" && connectionRoute && (
                <div
                  className={`px-3 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-medium ${
                    connectionRoute === "relay"
                      ? "bg-sky-500/20 border-sky-400/35 text-sky-200"
                      : "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"
                  }`}
                  title={
                    connectionRoute === "relay"
                      ? "Relayed through TURN server for strict NAT/firewall traversal"
                      : "Direct peer-to-peer WebRTC DTLS-SRTP connection"
                  }
                >
                  {connectionRoute === "relay" ? "TURN Relay" : "P2P Direct"}
                </div>
              )}
              {isScreenSharing && (
                <div className="px-3 py-1.5 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-400/40 flex items-center gap-1.5 text-emerald-200 text-xs font-semibold">
                  <FaDesktop className="w-3 h-3" />
                  <span>Sharing Screen</span>
                </div>
              )}
            </div>

            {/* Bottom Call Controls */}
            <div className="absolute bottom-5 sm:bottom-7 left-1/2 -translate-x-1/2">
              <div className="flex items-center gap-2.5 sm:gap-3.5 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full bg-black/55 backdrop-blur-md border border-white/15 shadow-2xl">
                {callType === "video" && (
                  <button
                    onClick={toggleVideo}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                      isVideoEnabled
                        ? "bg-white/15 hover:bg-white/25 text-white"
                        : "bg-rose-500 hover:bg-rose-600 text-white"
                    }`}
                    title={isVideoEnabled ? "Turn off camera" : "Turn on camera"}
                  >
                    {isVideoEnabled ? (
                      <FaVideo className="w-5 h-5" />
                    ) : (
                      <FaVideoSlash className="w-5 h-5" />
                    )}
                  </button>
                )}

                {callType === "video" && callStatus === "connected" && (
                  <button
                    onClick={handleToggleScreenShare}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                      isScreenSharing
                        ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/30"
                        : "bg-white/15 hover:bg-white/25 text-white"
                    }`}
                    title={
                      isScreenSharing ? "Stop sharing screen" : "Share screen"
                    }
                  >
                    <FaDesktop className="w-5 h-5" />
                  </button>
                )}

                <button
                  onClick={toggleAudio}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                    isAudioEnabled
                      ? "bg-white/15 hover:bg-white/25 text-white"
                      : "bg-rose-500 hover:bg-rose-600 text-white"
                  }`}
                  title={isAudioEnabled ? "Mute microphone" : "Unmute microphone"}
                >
                  {isAudioEnabled ? (
                    <FaMicrophone className="w-5 h-5" />
                  ) : (
                    <FaMicrophoneSlash className="w-5 h-5" />
                  )}
                </button>

                <button
                  onClick={handleEndCall}
                  className="w-12 h-12 bg-rose-500 hover:bg-rose-600 rounded-full flex items-center justify-center text-white shadow-lg shadow-rose-500/30 transition"
                  title="End call"
                >
                  <FaPhoneSlash className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {callStatus === "calling" && (
          <button
            onClick={handleEndCall}
            className="absolute top-4 right-4 w-9 h-9 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition"
          >
            <FaTimes className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export default VideoCallModel;
