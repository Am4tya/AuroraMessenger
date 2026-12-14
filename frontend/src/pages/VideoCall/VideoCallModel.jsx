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

  // Bind remote stream (works for both video & audio calls)
  useEffect(() => {
    if (remoteStream && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const handleEndCall = useCallback(() => {
    const participantId = currentCall?.participantId || incomingCall?.callerId;
    const callId = currentCall?.callId || incomingCall?.callId;

    if (participantId && callId && socket) {
      socket.emit("end_call", {
        callId: callId,
        participantId: participantId,
      });
    }

    endCall();
  }, [currentCall, incomingCall, socket, endCall]);

  // Initialize media stream
  const initialzeMedia = useCallback(
    async (video = true) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: video ? { width: 640, height: 480 } : false,
          audio: true,
        });
        setLocalStream(stream);
        return stream;
      } catch (error) {
        console.error("Media error", error);
        throw error;
      }
    },
    [setLocalStream],
  );

  // Create peer connection with dynamic STUN + TURN servers & ICE restart recovery
  const createPeerConnection = useCallback(
    (stream, role, rtcConfig = FALLBACK_RTC_CONFIGURATION) => {
      iceRestartedRef.current = false;
      const pc = new RTCPeerConnection(rtcConfig);

      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          const participantId =
            currentCall?.participantId || incomingCall?.callerId;
          const callId = currentCall?.callId || incomingCall?.callId;

          if (participantId && callId) {
            socket.emit("webrtc_ice_candidate", {
              candidate: event.candidate,
              receiverId: participantId,
              callId: callId,
            });
          }
        }
      };

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setRemoteStream(event.streams[0]);
        } else {
          const mediaStream = new MediaStream([event.track]);
          setRemoteStream(mediaStream);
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
            const participantId = currentCall?.participantId;
            const callId = currentCall?.callId;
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
        if (pc.connectionState === "failed") {
          setCallStatus("failed");
          setTimeout(handleEndCall, 2000);
        }
      };

      setPeerConnection(pc);
      return pc;
    },
    [
      socket,
      currentCall,
      incomingCall,
      setRemoteStream,
      setCallStatus,
      handleEndCall,
      setPeerConnection,
    ],
  );

  // Caller: Initialize call after acceptance
  const initializeCallerCall = useCallback(async () => {
    try {
      setCallStatus("connecting");
      const [stream, iceInfo] = await Promise.all([
        initialzeMedia(callType === "video"),
        resolveRtcConfiguration(),
      ]);
      const pc = createPeerConnection(stream, "CALLER", iceInfo.config);

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: callType === "video",
      });

      await pc.setLocalDescription(offer);

      socket.emit("webrtc_offer", {
        offer,
        receiverId: currentCall?.participantId,
        callId: currentCall?.callId,
      });
    } catch (error) {
      console.error("Caller Error", error);
      setCallStatus("failed");
      setTimeout(handleEndCall, 2000);
    }
  }, [
    setCallStatus,
    initialzeMedia,
    callType,
    createPeerConnection,
    socket,
    currentCall,
    handleEndCall,
  ]);

  // Receiver: Answer call
  const handleAnswerCall = async () => {
    try {
      setCallStatus("connecting");
      const [stream, iceInfo] = await Promise.all([
        initialzeMedia(callType === "video"),
        resolveRtcConfiguration(),
      ]);
      createPeerConnection(stream, "RECEIVER", iceInfo.config);

      socket.emit("accept_call", {
        callerId: incomingCall?.callerId,
        callId: incomingCall?.callId,
        receiverInfo: {
          username: user?.username,
          profilePicture: user?.profilePicture,
        },
      });

      setCurrentCall({
        callId: incomingCall?.callId,
        participantId: incomingCall?.callerId,
        participantName: incomingCall?.callerName,
        participantAvatar: incomingCall?.callerAvatar,
      });

      clearIncomingCall();
    } catch (error) {
      console.error("Receiver Error:", error);
      handleEndCall();
    }
  };

  // Receiver: Reject call
  const handleRejectCall = () => {
    if (incomingCall && socket) {
      socket.emit("reject_call", {
        callerId: incomingCall?.callerId,
        callId: incomingCall?.callId,
      });
    }
    endCall();
  };

  // Socket event listeners
  useEffect(() => {
    if (!socket) return;

    const handleCallAccepted = () => {
      if (currentCall) {
        setTimeout(() => {
          initializeCallerCall();
        }, 500);
      }
    };

    const handleCallRejected = () => {
      setCallStatus("rejected");
    };

    const handleCallEnded = () => {
      endCall();
    };

    const handleWebRTCOffer = async ({ offer, senderId, callId }) => {
      if (!peerConnection) return;
      try {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription(offer),
        );
        await processQueuedIceCandidates();
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);

        socket.emit("webrtc_answer", {
          answer,
          receiverId: senderId,
          callId,
        });
      } catch (error) {
        console.error("Receiver offer error", error);
      }
    };

    const handleWebRTCAnswer = async ({ answer }) => {
      if (!peerConnection || peerConnection.signalingState === "closed") return;
      try {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription(answer),
        );
        await processQueuedIceCandidates();
      } catch (error) {
        console.error("Caller answer error", error);
      }
    };

    const handleWebRTCIceCandidates = async ({ candidate }) => {
      if (peerConnection && peerConnection.signalingState !== "closed") {
        if (peerConnection.remoteDescription) {
          try {
            await peerConnection.addIceCandidate(
              new RTCIceCandidate(candidate),
            );
          } catch (error) {
            console.log("ICE candidate error", error);
          }
        } else {
          addIceCandidate(candidate);
        }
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
    peerConnection,
    currentCall,
    incomingCall,
    user,
    addIceCandidate,
    endCall,
    initializeCallerCall,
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
            {/* Remote Video/Audio Element */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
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
