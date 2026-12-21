import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LuMic,
  LuMicOff,
  LuMonitor,
  LuMonitorOff,
  LuPhone,
  LuPhoneOff,
  LuUsers,
  LuVideo,
  LuVideoOff,
} from "react-icons/lu";
import { toast } from "react-toastify";
import useGroupCallStore from "../../store/groupCallStore";
import useUserStore from "../../store/useUserStore";
import { getIceServersApi } from "../../services/user.service";
import { startIncomingRingtone, stopCallTones } from "../../utils/callTones";

const FALLBACK_ICE = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

const formatDuration = (seconds) => {
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
};

// Dedicated tile so each remote stream binds cleanly without re-creating video elements
const RemoteParticipantTile = ({ peer, isAudioOnlyCall }) => {
  const videoRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    if (!peer?.stream) return;
    if (videoRef.current) {
      videoRef.current.srcObject = peer.stream;
      videoRef.current.play?.().catch(() => {});
    }
    if (audioRef.current) {
      audioRef.current.srcObject = peer.stream;
      audioRef.current.play?.().catch(() => {});
    }
  }, [peer?.stream]);

  const hasLiveVideo =
    !isAudioOnlyCall &&
    Boolean(peer?.stream?.getVideoTracks()?.some((t) => t.readyState === "live" && t.enabled));

  return (
    <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center min-h-[190px] sm:min-h-[230px]">
      <audio ref={audioRef} autoPlay playsInline className="sr-only" />
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover ${hasLiveVideo ? "block" : "hidden"}`}
      />

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center p-4 text-center">
          <div className="w-20 h-20 rounded-full overflow-hidden ring-4 ring-indigo-500/30 mb-2.5 bg-slate-800 flex items-center justify-center">
            {peer?.profilePicture ? (
              <img
                src={peer.profilePicture}
                alt={peer.username}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xl font-bold text-slate-300">
                {(peer?.username || "M").slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <p className="text-sm font-semibold text-white truncate max-w-[180px]">
            {peer?.username || "Member"}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {peer?.stream ? "Connected" : "Connecting..."}
          </p>
        </div>
      )}

      {/* Participant Name Pill */}
      <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-md border border-white/10 text-white text-[11px] font-medium flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        <span className="truncate max-w-[140px]">{peer?.username || "Member"}</span>
      </div>
    </div>
  );
};

const GroupCallModal = ({ socket }) => {
  const { user } = useUserStore();
  const {
    activeGroupCall,
    incomingGroupCall,
    setActiveGroupCall,
    setIncomingGroupCall,
    dismissIncomingGroupCall,
    setOngoingGroupCall,
    registerGroupCallHandlers,
  } = useGroupCallStore();

  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [remotePeers, setRemotePeers] = useState([]); // [{ userId, username, profilePicture, stream }]
  const [callSeconds, setCallSeconds] = useState(0);

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const activeCallRef = useRef(null);
  const peerConnectionsRef = useRef(new Map()); // userId -> RTCPeerConnection
  const iceQueuesRef = useRef(new Map()); // userId -> RTCIceCandidateInit[]
  const iceConfigRef = useRef(FALLBACK_ICE);

  useEffect(() => {
    activeCallRef.current = activeGroupCall;
  }, [activeGroupCall]);

  // Bind local video/screen stream to self tile
  useEffect(() => {
    const preview = isScreenSharing && screenStream ? screenStream : localStream;
    if (localVideoRef.current && preview) {
      localVideoRef.current.srcObject = preview;
    }
  }, [localStream, screenStream, isScreenSharing]);

  // Call duration timer
  useEffect(() => {
    if (!activeGroupCall) {
      setCallSeconds(0);
      return undefined;
    }
    const timer = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [activeGroupCall]);

  // Incoming group call ringtone
  useEffect(() => {
    if (incomingGroupCall && !activeGroupCall) {
      startIncomingRingtone();
    } else {
      stopCallTones();
    }
    return () => stopCallTones();
  }, [incomingGroupCall, activeGroupCall]);

  const resolveIceConfig = useCallback(async () => {
    try {
      const res = await Promise.race([
        getIceServersApi(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("ICE timeout")), 3500),
        ),
      ]);
      if (Array.isArray(res?.data?.iceServers) && res.data.iceServers.length > 0) {
        iceConfigRef.current = {
          iceServers: res.data.iceServers,
          iceCandidatePoolSize: 4,
        };
        return iceConfigRef.current;
      }
    } catch {
      // fallback to Google STUN
    }
    return iceConfigRef.current;
  }, []);

  const acquireLocalMedia = useCallback(async (wantVideo) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.warning(
        "Camera/mic unavailable on insecure HTTP. Joining group call in listen-only mode.",
      );
      setIsVideoEnabled(false);
      setIsAudioEnabled(false);
      return null;
    }

    if (wantVideo) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: true,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsVideoEnabled(true);
        setIsAudioEnabled(true);
        return stream;
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: true,
          });
          toast.info("Camera unavailable — joined group call with microphone only.");
          localStreamRef.current = audioOnly;
          setLocalStream(audioOnly);
          setIsVideoEnabled(false);
          setIsAudioEnabled(true);
          return audioOnly;
        } catch {
          toast.warning("Microphone/camera unavailable — joined in listen-only mode.");
          setIsVideoEnabled(false);
          setIsAudioEnabled(false);
          return null;
        }
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: true,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setIsVideoEnabled(false);
      setIsAudioEnabled(true);
      return stream;
    } catch {
      toast.warning("Microphone unavailable — joined in listen-only mode.");
      setIsVideoEnabled(false);
      setIsAudioEnabled(false);
      return null;
    }
  }, []);

  const closePeerConnection = useCallback((peerUserId) => {
    const key = String(peerUserId);
    const pc = peerConnectionsRef.current.get(key);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      peerConnectionsRef.current.delete(key);
    }
    iceQueuesRef.current.delete(key);
    setRemotePeers((prev) => prev.filter((p) => String(p.userId) !== key));
  }, []);

  const cleanupAllMediaAndPeers = useCallback(() => {
    peerConnectionsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    peerConnectionsRef.current.clear();
    iceQueuesRef.current.clear();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    setScreenStream(null);
    setLocalStream(null);
    setIsScreenSharing(false);
    setRemotePeers([]);
    setActiveGroupCall(null);
  }, [setActiveGroupCall]);

  const upsertRemotePeer = useCallback((peerInfo, stream = null) => {
    const idStr = String(peerInfo.userId);
    setRemotePeers((prev) => {
      const idx = prev.findIndex((p) => String(p.userId) === idStr);
      if (idx === -1) {
        return [
          ...prev,
          {
            userId: idStr,
            username: peerInfo.username || "Member",
            profilePicture: peerInfo.profilePicture || "",
            stream,
          },
        ];
      }
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        username: peerInfo.username || next[idx].username,
        profilePicture: peerInfo.profilePicture || next[idx].profilePicture,
        stream: stream || next[idx].stream,
      };
      return next;
    });
  }, []);

  const createMeshPeerConnection = useCallback(
    (peerInfo, conversationId) => {
      const peerKey = String(peerInfo.userId);
      const existing = peerConnectionsRef.current.get(peerKey);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection(iceConfigRef.current);
      peerConnectionsRef.current.set(peerKey, pc);
      upsertRemotePeer(peerInfo, null);

      // Attach active tracks (using screen share video track if currently sharing)
      const camStream = localStreamRef.current;
      const activeScreenTrack = screenStreamRef.current?.getVideoTracks()?.[0];
      const wantVideo = activeCallRef.current?.callType === "video";
      if (camStream && camStream.getTracks().length > 0) {
        camStream.getTracks().forEach((track) => {
          if (track.kind === "video" && activeScreenTrack) {
            pc.addTrack(activeScreenTrack, screenStreamRef.current);
          } else {
            pc.addTrack(track, camStream);
          }
        });
        if (wantVideo && camStream.getVideoTracks().length === 0) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" });
        if (wantVideo) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit("group_webrtc_ice_candidate", {
            conversationId,
            targetUserId: peerKey,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const remoteStream =
          event.streams?.[0] || new MediaStream([event.track]);
        upsertRemotePeer(peerInfo, remoteStream);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          // Allow socket leave event to clean up gracefully
        }
      };

      return pc;
    },
    [socket, upsertRemotePeer],
  );

  const flushIceQueue = useCallback(async (peerKey, pc) => {
    const queued = iceQueuesRef.current.get(peerKey) || [];
    if (queued.length === 0) return;
    iceQueuesRef.current.set(peerKey, []);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale ICE candidates
      }
    }
  }, []);

  // Start a new group call (or join if already live)
  const startGroupCall = useCallback(
    async (groupContact, callType = "video") => {
      if (!socket || !groupContact?._id || !user?._id) return;
      if (activeCallRef.current) {
        toast.info("You are already in a group call");
        return;
      }

      try {
        const wantVideo = callType === "video";
        await Promise.all([acquireLocalMedia(wantVideo), resolveIceConfig()]);

        setActiveGroupCall({
          conversationId: String(groupContact._id),
          callId: null,
          groupName: groupContact.username || groupContact.groupName || "Group Call",
          groupAvatar: groupContact.profilePicture || groupContact.groupAvatar || "",
          callType,
          hostId: String(user._id),
        });
        dismissIncomingGroupCall();

        socket.emit("group_call_start", {
          conversationId: String(groupContact._id),
          callType,
          userInfo: {
            username: user.username,
            profilePicture: user.profilePicture,
          },
        });
      } catch (err) {
        console.error("Failed to start group call:", err);
        cleanupAllMediaAndPeers();
        toast.error("Allow microphone/camera permission to start a group call");
      }
    },
    [
      socket,
      user,
      acquireLocalMedia,
      resolveIceConfig,
      setActiveGroupCall,
      dismissIncomingGroupCall,
      cleanupAllMediaAndPeers,
    ],
  );

  // Join an existing/incoming group call
  const joinGroupCall = useCallback(
    async (callInfo) => {
      if (!socket || !callInfo?.conversationId || !user?._id) return;
      if (activeCallRef.current) {
        toast.info("Leave your current group call first");
        return;
      }

      try {
        const wantVideo = callInfo.callType !== "audio";
        await Promise.all([acquireLocalMedia(wantVideo), resolveIceConfig()]);

        setActiveGroupCall({
          conversationId: String(callInfo.conversationId),
          callId: callInfo.callId || null,
          groupName: callInfo.groupName || "Group Call",
          groupAvatar: callInfo.groupAvatar || "",
          callType: wantVideo ? "video" : "audio",
          hostId: callInfo.callerId || null,
        });
        dismissIncomingGroupCall();

        socket.emit("group_call_join", {
          conversationId: String(callInfo.conversationId),
          userInfo: {
            username: user.username,
            profilePicture: user.profilePicture,
          },
        });
      } catch (err) {
        console.error("Failed to join group call:", err);
        cleanupAllMediaAndPeers();
        toast.error("Allow microphone/camera permission to join the group call");
      }
    },
    [
      socket,
      user,
      acquireLocalMedia,
      resolveIceConfig,
      setActiveGroupCall,
      dismissIncomingGroupCall,
      cleanupAllMediaAndPeers,
    ],
  );

  // Register handlers in Zustand store so ChatWindow can trigger them
  useEffect(() => {
    registerGroupCallHandlers({ startGroupCall, joinGroupCall });
  }, [registerGroupCallHandlers, startGroupCall, joinGroupCall]);

  const handleLeaveGroupCall = useCallback(() => {
    const convId = activeCallRef.current?.conversationId;
    if (convId && socket) {
      socket.emit("group_call_leave", { conversationId: convId });
    }
    cleanupAllMediaAndPeers();
  }, [socket, cleanupAllMediaAndPeers]);

  // Toggle mic
  const handleToggleAudio = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isAudioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsAudioEnabled(next);
  };

  // Toggle camera
  const handleToggleVideo = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isVideoEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsVideoEnabled(next);
  };

  // Stop screen share and restore camera track across all mesh peers
  const stopGroupScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const camTrack = localStreamRef.current?.getVideoTracks()?.[0];
    if (camTrack) {
      const promises = [];
      peerConnectionsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) promises.push(sender.replaceTrack(camTrack).catch(() => {}));
      });
      await Promise.all(promises);
    }
    setScreenStream(null);
    setIsScreenSharing(false);
  }, []);

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      await stopGroupScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("Screen sharing is not supported in this browser");
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" },
        audio: false,
      });
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = display;
      const promises = [];
      peerConnectionsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          promises.push(sender.replaceTrack(screenTrack).catch(() => {}));
        }
      });
      await Promise.all(promises);

      screenTrack.onended = () => {
        stopGroupScreenShare();
      };
      setScreenStream(display);
      setIsScreenSharing(true);
    } catch (err) {
      if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
        toast.error("Could not start screen sharing");
      }
    }
  };

  // Socket.IO listeners for Group Calls
  useEffect(() => {
    if (!socket) return undefined;

    const onIncomingGroupCall = (payload) => {
      if (!payload?.conversationId) return;
      setOngoingGroupCall(payload.conversationId, {
        conversationId: payload.conversationId,
        callId: payload.callId,
        callType: payload.callType,
        groupName: payload.groupName,
        groupAvatar: payload.groupAvatar,
        participantCount: payload.participantCount || 1,
      });

      if (!activeCallRef.current) {
        setIncomingGroupCall(payload);
      }
    };

    const onGroupCallJoined = async (payload) => {
      if (!payload?.conversationId) return;
      setActiveGroupCall({
        conversationId: payload.conversationId,
        callId: payload.callId,
        groupName: payload.groupName,
        groupAvatar: payload.groupAvatar,
        callType: payload.callType,
        hostId: payload.hostId,
      });

      // As the joiner, initiate WebRTC offers to all peers already in the room
      const peers = payload.peers || [];
      for (const peer of peers) {
        try {
          const pc = createMeshPeerConnection(peer, payload.conversationId);
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: payload.callType !== "audio",
          });
          await pc.setLocalDescription(offer);
          socket.emit("group_webrtc_offer", {
            conversationId: payload.conversationId,
            targetUserId: String(peer.userId),
            offer,
            senderInfo: {
              username: user?.username,
              profilePicture: user?.profilePicture,
            },
          });
        } catch (err) {
          console.error("Failed to create group offer for peer:", peer.userId, err);
        }
      }
    };

    const onPeerJoined = ({ peer }) => {
      if (peer?.userId) {
        upsertRemotePeer(peer, null);
      }
    };

    const onPeerLeft = ({ userId }) => {
      if (userId) closePeerConnection(userId);
    };

    const onGroupCallUpdated = (payload) => {
      if (payload?.conversationId) {
        setOngoingGroupCall(payload.conversationId, payload);
      }
    };

    const onGroupCallEnded = ({ conversationId }) => {
      if (conversationId) {
        setOngoingGroupCall(conversationId, null);
      }
      if (
        useGroupCallStore.getState().incomingGroupCall?.conversationId ===
        String(conversationId)
      ) {
        dismissIncomingGroupCall();
      }
      if (
        activeCallRef.current?.conversationId === String(conversationId)
      ) {
        cleanupAllMediaAndPeers();
      }
    };

    const onGroupOffer = async ({ conversationId, fromUserId, senderInfo, offer }) => {
      if (!activeCallRef.current || activeCallRef.current.conversationId !== String(conversationId)) {
        return;
      }
      try {
        const peerKey = String(fromUserId);
        const pc = createMeshPeerConnection(
          {
            userId: peerKey,
            username: senderInfo?.username || "Member",
            profilePicture: senderInfo?.profilePicture || "",
          },
          conversationId,
        );
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushIceQueue(peerKey, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("group_webrtc_answer", {
          conversationId,
          targetUserId: peerKey,
          answer,
        });
      } catch (err) {
        console.error("Failed to handle group WebRTC offer:", err);
      }
    };

    const onGroupAnswer = async ({ fromUserId, answer }) => {
      const peerKey = String(fromUserId);
      const pc = peerConnectionsRef.current.get(peerKey);
      if (!pc || pc.signalingState === "closed") return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushIceQueue(peerKey, pc);
      } catch (err) {
        console.error("Failed to handle group WebRTC answer:", err);
      }
    };

    const onGroupIce = async ({ fromUserId, candidate }) => {
      const peerKey = String(fromUserId);
      const pc = peerConnectionsRef.current.get(peerKey);
      if (pc && pc.remoteDescription && pc.signalingState !== "closed") {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore
        }
      } else {
        const list = iceQueuesRef.current.get(peerKey) || [];
        list.push(candidate);
        iceQueuesRef.current.set(peerKey, list);
      }
    };

    socket.on("incoming_group_call", onIncomingGroupCall);
    socket.on("group_call_joined", onGroupCallJoined);
    socket.on("group_call_peer_joined", onPeerJoined);
    socket.on("group_call_peer_left", onPeerLeft);
    socket.on("group_call_updated", onGroupCallUpdated);
    socket.on("group_call_ended", onGroupCallEnded);
    socket.on("group_webrtc_offer", onGroupOffer);
    socket.on("group_webrtc_answer", onGroupAnswer);
    socket.on("group_webrtc_ice_candidate", onGroupIce);

    return () => {
      socket.off("incoming_group_call", onIncomingGroupCall);
      socket.off("group_call_joined", onGroupCallJoined);
      socket.off("group_call_peer_joined", onPeerJoined);
      socket.off("group_call_peer_left", onPeerLeft);
      socket.off("group_call_updated", onGroupCallUpdated);
      socket.off("group_call_ended", onGroupCallEnded);
      socket.off("group_webrtc_offer", onGroupOffer);
      socket.off("group_webrtc_answer", onGroupAnswer);
      socket.off("group_webrtc_ice_candidate", onGroupIce);
    };
  }, [
    socket,
    user?.username,
    user?.profilePicture,
    setOngoingGroupCall,
    setIncomingGroupCall,
    dismissIncomingGroupCall,
    setActiveGroupCall,
    createMeshPeerConnection,
    upsertRemotePeer,
    closePeerConnection,
    flushIceQueue,
    cleanupAllMediaAndPeers,
  ]);

  // 1. Incoming Group Call Ring Overlay
  if (incomingGroupCall && !activeGroupCall) {
    const isAudio = incomingGroupCall.callType === "audio";
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-7 text-center text-white">
          <div className="relative inline-block mb-5">
            <div className="absolute inset-0 rounded-3xl bg-indigo-500/30 animate-ping" />
            <img
              src={incomingGroupCall.groupAvatar || incomingGroupCall.callerAvatar}
              alt={incomingGroupCall.groupName}
              className="relative w-24 h-24 rounded-3xl object-cover ring-4 ring-indigo-500/50 shadow-xl"
            />
          </div>

          <p className="text-[11px] uppercase tracking-wider text-indigo-400 font-semibold mb-1">
            Incoming Group {isAudio ? "Voice" : "Video"} Call
          </p>
          <h3 className="text-xl font-bold truncate">
            {incomingGroupCall.groupName}
          </h3>
          <p className="text-xs text-slate-400 mt-1 mb-7">
            Started by {incomingGroupCall.callerName}
          </p>

          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={dismissIncomingGroupCall}
              className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-lg shadow-rose-500/25 transition hover:scale-105"
              title="Ignore (you can still join from the group chat)"
            >
              <LuPhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => joinGroupCall(incomingGroupCall)}
              className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/25 transition hover:scale-105"
              title="Join group call"
            >
              {isAudio ? (
                <LuPhone className="w-6 h-6" />
              ) : (
                <LuVideo className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeGroupCall) return null;

  const isAudioOnly = activeGroupCall.callType === "audio";
  const totalParticipants = 1 + remotePeers.length;
  const gridColsClass =
    totalParticipants <= 1
      ? "grid-cols-1 max-w-xl mx-auto"
      : totalParticipants <= 4
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-2 lg:grid-cols-3";

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4">
      <div className="w-full h-[94dvh] sm:h-[88vh] max-w-5xl rounded-2xl sm:rounded-3xl bg-[#0b1120] border border-slate-800 shadow-2xl flex flex-col overflow-hidden text-white">
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800/90 bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={activeGroupCall.groupAvatar}
              alt={activeGroupCall.groupName}
              className="w-9 h-9 rounded-xl object-cover shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold truncate">
                {activeGroupCall.groupName}
              </h3>
              <p className="text-[11px] text-slate-400">
                Group {isAudioOnly ? "voice" : "video"} call ·{" "}
                {formatDuration(callSeconds)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
              <LuUsers className="w-3.5 h-3.5" />
              <span>
                {totalParticipants}{" "}
                {totalParticipants === 1 ? "in call" : "in call"}
              </span>
            </span>
          </div>
        </div>

        {/* Participant Video / Audio Grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 flex items-center">
          <div className={`grid ${gridColsClass} gap-3 w-full`}>
            {/* Self Tile */}
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-indigo-500/35 flex items-center justify-center min-h-[190px] sm:min-h-[230px]">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  !isAudioOnly && (isVideoEnabled || isScreenSharing)
                    ? "block"
                    : "hidden"
                }`}
              />

              {(isAudioOnly || (!isVideoEnabled && !isScreenSharing)) && (
                <div className="flex flex-col items-center justify-center p-4 text-center">
                  <div className="w-20 h-20 rounded-full overflow-hidden ring-4 ring-indigo-500/40 mb-2.5 bg-slate-800">
                    <img
                      src={user?.profilePicture}
                      alt={user?.username}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className="text-sm font-semibold">{user?.username} (You)</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAudioOnly ? "Voice connected" : "Camera off"}
                  </p>
                </div>
              )}

              <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-md border border-white/10 text-white text-[11px] font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                <span>
                  You{isScreenSharing ? " · Sharing Screen" : ""}
                </span>
                {!isAudioEnabled && (
                  <LuMicOff className="w-3 h-3 text-rose-400" />
                )}
              </div>
            </div>

            {/* Remote Participants */}
            {remotePeers.map((peer) => (
              <RemoteParticipantTile
                key={peer.userId}
                peer={peer}
                isAudioOnlyCall={isAudioOnly}
              />
            ))}
          </div>
        </div>

        {/* Waiting hint when alone in room */}
        {remotePeers.length === 0 && (
          <p className="text-center text-xs text-slate-400 pb-2">
            Waiting for other group members to join...
          </p>
        )}

        {/* Bottom Control Dock */}
        <div className="px-4 py-4 border-t border-slate-800/90 bg-slate-900/80 flex items-center justify-center gap-3 shrink-0">
          {!isAudioOnly && (
            <button
              type="button"
              onClick={handleToggleVideo}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                isVideoEnabled
                  ? "bg-slate-800 hover:bg-slate-700 text-white"
                  : "bg-rose-500 hover:bg-rose-600 text-white"
              }`}
              title={isVideoEnabled ? "Turn camera off" : "Turn camera on"}
            >
              {isVideoEnabled ? (
                <LuVideo className="w-5 h-5" />
              ) : (
                <LuVideoOff className="w-5 h-5" />
              )}
            </button>
          )}

          {!isAudioOnly && (
            <button
              type="button"
              onClick={handleToggleScreenShare}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                isScreenSharing
                  ? "bg-emerald-500 hover:bg-emerald-600 text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-white"
              }`}
              title={isScreenSharing ? "Stop sharing screen" : "Share screen"}
            >
              {isScreenSharing ? (
                <LuMonitorOff className="w-5 h-5" />
              ) : (
                <LuMonitor className="w-5 h-5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleAudio}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
              isAudioEnabled
                ? "bg-slate-800 hover:bg-slate-700 text-white"
                : "bg-rose-500 hover:bg-rose-600 text-white"
            }`}
            title={isAudioEnabled ? "Mute microphone" : "Unmute microphone"}
          >
            {isAudioEnabled ? (
              <LuMic className="w-5 h-5" />
            ) : (
              <LuMicOff className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleLeaveGroupCall}
            className="px-5 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg shadow-rose-600/25 transition"
            title="Leave group call"
          >
            <LuPhoneOff className="w-4 h-4" />
            <span>Leave</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default GroupCallModal;
