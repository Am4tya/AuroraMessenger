import axiosInstance from "./url.service";

export const signUpUser = async (formData) => {
  try {
    const response = await axiosInstance.post("/auth/signup", formData, {
      headers:
        formData instanceof FormData
          ? { "Content-Type": "multipart/form-data" }
          : undefined,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const loginWithPassword = async ({ identifier, password }) => {
  try {
    const response = await axiosInstance.post("/auth/login", {
      identifier,
      password,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const requestPasswordReset = async (identifier) => {
  try {
    const response = await axiosInstance.post("/auth/forgot-password", {
      identifier,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const verifyResetOtpApi = async ({
  email,
  phoneNumber,
  phoneSuffix,
  otp,
}) => {
  try {
    const response = await axiosInstance.post("/auth/verify-reset-otp", {
      email,
      phoneNumber,
      phoneSuffix,
      otp,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const resetPasswordWithOtp = async ({ resetToken, newPassword }) => {
  try {
    const response = await axiosInstance.post("/auth/reset-password", {
      resetToken,
      newPassword,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const sendOtp = async (phoneNumber, phoneSuffix, email) => {
  try {
    const response = await axiosInstance.post("/auth/send-otp", {
      phoneNumber,
      phoneSuffix,
      email,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const verifyOtp = async (phoneNumber, phoneSuffix, otp, email) => {
  try {
    const response = await axiosInstance.post("/auth/verify-otp", {
      phoneNumber,
      phoneSuffix,
      otp,
      email,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const updateUserProfile = async (updateData) => {
  try {
    const response = await axiosInstance.put(
      "/auth/update-profile",
      updateData,
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const checkUserAuth = async () => {
  try {
    const response = await axiosInstance.get("/auth/check-auth");
    if (response.data.status === "success") {
      return { isAuthenticated: true, user: response?.data?.data };
    } else if (response.data.status === "error") {
      return { isAuthenticated: false };
    }
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const logoutUser = async () => {
  try {
    const response = await axiosInstance.get("/auth/logout");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getAllUsers = async () => {
  try {
    const response = await axiosInstance.get("/auth/users");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

// Friends & discovery APIs
export const searchUsersApi = async (query = "") => {
  try {
    const response = await axiosInstance.get("/auth/search", {
      params: { q: query },
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getFriendsOverviewApi = async () => {
  try {
    const response = await axiosInstance.get("/auth/friends");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const sendFriendRequestApi = async (targetUserId) => {
  try {
    const response = await axiosInstance.post(
      `/auth/friends/request/${targetUserId}`,
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const acceptFriendRequestApi = async (requesterId) => {
  try {
    const response = await axiosInstance.post(
      `/auth/friends/accept/${requesterId}`,
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const declineFriendRequestApi = async (targetUserId) => {
  try {
    const response = await axiosInstance.post(
      `/auth/friends/decline/${targetUserId}`,
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const removeFriendApi = async (friendId) => {
  try {
    const response = await axiosInstance.delete(`/auth/friends/${friendId}`);
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

// Settings, privacy, block list & account management APIs
export const updatePrivacySettingsApi = async (privacySettings) => {
  try {
    const response = await axiosInstance.put(
      "/auth/privacy-settings",
      privacySettings,
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const changePasswordApi = async ({ currentPassword, newPassword }) => {
  try {
    const response = await axiosInstance.put("/auth/change-password", {
      currentPassword,
      newPassword,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getBlockedUsersApi = async () => {
  try {
    const response = await axiosInstance.get("/auth/blocked");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const blockUserApi = async (targetUserId) => {
  try {
    const response = await axiosInstance.post(`/auth/block/${targetUserId}`);
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const unblockUserApi = async (targetUserId) => {
  try {
    const response = await axiosInstance.delete(`/auth/block/${targetUserId}`);
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const deleteAccountApi = async () => {
  try {
    const response = await axiosInstance.delete("/auth/account");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const savePublicKeyApi = async ({ publicKey, keyFingerprint }) => {
  try {
    const response = await axiosInstance.put("/auth/public-key", {
      publicKey,
      keyFingerprint,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getKeyBackupApi = async () => {
  try {
    const response = await axiosInstance.get("/auth/key-backup");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const saveKeyBackupApi = async (backupPayload) => {
  try {
    const response = await axiosInstance.put("/auth/key-backup", backupPayload);
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const saveGroupKeysApi = async (
  conversationId,
  encryptedGroupKeys,
  keyVersion = 1,
) => {
  try {
    const response = await axiosInstance.put(
      `/chats/groups/${conversationId}/keys`,
      { encryptedGroupKeys, keyVersion },
    );
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getSessionsApi = async () => {
  try {
    const response = await axiosInstance.get("/auth/sessions");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const revokeSessionApi = async (sessionId) => {
  try {
    const response = await axiosInstance.delete(`/auth/sessions/${sessionId}`);
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const logoutAllDevicesApi = async () => {
  try {
    const response = await axiosInstance.post("/auth/logout-all");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const translateMessageApi = async ({ text, targetLang }) => {
  try {
    const response = await axiosInstance.post("/chats/translate", {
      text,
      targetLang,
    });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const fetchLinkPreviewApi = async (url) => {
  try {
    const response = await axiosInstance.post("/chats/link-preview", { url });
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};

export const getIceServersApi = async () => {
  try {
    const response = await axiosInstance.get("/chats/ice-servers");
    return response.data;
  } catch (error) {
    throw error.response ? error.response.data : error.message;
  }
};
