import axios from "axios";

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const productionApiUrl = "https://nk-gupta-stores-api.vercel.app/api";
const localApiUrl = "http://localhost:5055/api";
const isLocalApiUrl = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(configuredApiUrl || "");
export const apiBaseUrl = import.meta.env.PROD && (!configuredApiUrl || isLocalApiUrl)
  ? productionApiUrl
  : configuredApiUrl || localApiUrl;
export const apiOrigin = apiBaseUrl.replace(/\/api\/?$/, "");

const api = axios.create({ baseURL: apiBaseUrl, withCredentials: true });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("ims-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("ims-token");
      localStorage.removeItem("ims-user");
      window.dispatchEvent(new Event("ims:unauthorized"));
    }
    return Promise.reject(error);
  }
);
export const messageOf = (error) => {
  const data = error?.response?.data;
  const details = data?.errors?.map((item) => `${item.field}: ${item.message}`).join("; ");
  if (details) return `${data.message || "Validation failed"}: ${details}`;
  return data?.message || error?.message || "Something went wrong";
};
export default api;
