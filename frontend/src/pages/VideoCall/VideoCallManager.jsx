import React, { useCallback, useEffect, useRef } from "react";
import useVideoCallStore from "../../store/videoCallStore";
import useUserStore from "../../store/useUserStore";
import VideoCallModel from "./VideoCallModel";
import { getSocket } from "../../services/chat.service";

const VideoCallManager = ({ socket: propSocket }) => {
  const {
    setIncomingCall,
    setCurrentCall,
    setCallType,
    setCallModalOpen,
    setCallStatus,
  } = useVideoCallStore();

  const { user } = useUserStore();
  const socket = propSocket || getSocket();
  const offlineTimerRef = useRef(null);
  const noAnswerTimerRef = useRef(null);

  const clearCallTimers = useCallback(() => {
    if (offlineTimerRef.current) {
      clearTimeout(offlineTimerRef.current);
      offlineTimerRef.current = null;
    }
    if (noAnswerTimerRef.current) {
      clearTimeout(noAnswerTimerRef.current);
      noAnswerTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!socket) return;

    // Handle incoming call
    const handleIncomingCall = ({
      callerId,
      callerName,
      callerAvatar,
      callType,
      callId,
    }) => {
      clearCallTimers();
      setIncomingCall({
        callerId,
        callerName,
        callerAvatar,
        callId,
      });

      setCallType(callType);
      setCallModalOpen(true);
      setCallStatus("ringing");
    };

    // Handle call failed (e.g., user is offline) — ring briefly, then show sleek offline popup
    const handleCallFailed = ({ reason }) => {
      clearCallTimers();
      const isOffline = reason?.toLowerCase().includes("offline");

      offlineTimerRef.current = setTimeout(() => {
        const { callStatus } = useVideoCallStore.getState();
        if (callStatus === "calling") {
          setCallStatus(isOffline ? "offline" : "failed");
        }
      }, 1500);
    };

    const handleClearTimersOnAnswer = () => {
      clearCallTimers();
    };

    socket.on("incoming_call", handleIncomingCall);
    socket.on("call_failed", handleCallFailed);
    socket.on("call_accepted", handleClearTimersOnAnswer);
    socket.on("call_rejected", handleClearTimersOnAnswer);
    socket.on("call_ended", handleClearTimersOnAnswer);

    return () => {
      clearCallTimers();
      socket.off("incoming_call", handleIncomingCall);
      socket.off("call_failed", handleCallFailed);
      socket.off("call_accepted", handleClearTimersOnAnswer);
      socket.off("call_rejected", handleClearTimersOnAnswer);
      socket.off("call_ended", handleClearTimersOnAnswer);
    };
  }, [
    socket,
    setIncomingCall,
    setCallType,
    setCallModalOpen,
    setCallStatus,
    clearCallTimers,
  ]);

  // Initiate voice or video call (works even if receiver is offline or socket is reconnecting)
  const initiateCall = useCallback(
    (receiverId, receiverName, receiverAvatar, callType = "video") => {
      const activeSock = socket || getSocket();
      if (!receiverId || !user?._id) return;

      clearCallTimers();
      const callId = `${user._id}-${receiverId}-${Date.now()}`;

      const callData = {
        callId,
        participantId: String(receiverId),
        participantName: receiverName,
        participantAvatar: receiverAvatar,
      };

      setCurrentCall(callData);
      setCallType(callType);
      setCallModalOpen(true);
      setCallStatus("calling");

      const emitCall = () => {
        // Ensure server has our caller presence bound before initiating
        activeSock?.emit("user_connected", user._id);
        activeSock?.emit("initiate_call", {
          callId,
          callerId: user._id,
          receiverId: String(receiverId),
          callType,
          callerInfo: {
            username: user.username,
            profilePicture: user.profilePicture,
          },
        });
      };

      if (activeSock?.connected) {
        emitCall();
      } else if (activeSock) {
        activeSock.once("connect", emitCall);
        activeSock.connect();
      }

      // If recipient is online but doesn't pick up within 30s, show "No Answer" popup
      noAnswerTimerRef.current = setTimeout(() => {
        const { callStatus, currentCall } = useVideoCallStore.getState();
        if (callStatus === "calling" && currentCall?.callId === callId) {
          activeSock?.emit("end_call", {
            callId,
            participantId: String(receiverId),
          });
          setCallStatus("no_answer");
        }
      }, 30000);
    },
    [
      user,
      socket,
      setCurrentCall,
      setCallType,
      setCallModalOpen,
      setCallStatus,
      clearCallTimers,
    ],
  );

  // Expose initiateCall on the store
  useEffect(() => {
    useVideoCallStore.getState().initiateCall = initiateCall;
  }, [initiateCall]);

  return <VideoCallModel socket={socket} />;
};

export default VideoCallManager;
