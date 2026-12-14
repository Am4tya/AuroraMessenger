import axiosInstance from "./url.service";

export const getAiChatsApi = async () => {
  const { data } = await axiosInstance.get("/ai/chats");
  return data;
};

export const getAiChatByIdApi = async (chatId) => {
  const { data } = await axiosInstance.get(`/ai/chats/${chatId}`);
  return data;
};

export const deleteAiChatApi = async (chatId) => {
  const { data } = await axiosInstance.delete(`/ai/chats/${chatId}`);
  return data;
};

export const sendAiMessageApi = async ({ chatId, prompt, mode, imageFile }) => {
  const formData = new FormData();
  if (chatId) formData.append("chatId", chatId);
  if (prompt) formData.append("prompt", prompt);
  if (mode) formData.append("mode", mode);
  if (imageFile) formData.append("media", imageFile, imageFile.name);

  const { data } = await axiosInstance.post("/ai/chat", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });
  return data;
};

export const assistChatDraftApi = async ({ text, action }) => {
  const { data } = await axiosInstance.post("/ai/assist", { text, action });
  return data;
};
