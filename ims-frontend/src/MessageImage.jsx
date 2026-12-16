import { useState } from "react";
import { apiOrigin } from "./api";

export default function MessageImage({ imageUrl }) {
  const [unavailable, setUnavailable] = useState(false);
  if (!imageUrl) return null;
  if (unavailable) return <div className="message-image-unavailable">This photo is no longer available.</div>;
  const src = imageUrl.startsWith("/") ? `${apiOrigin}${imageUrl}` : imageUrl;
  return <a className="message-image-link" href={src} target="_blank" rel="noreferrer">
    <img className="message-image" src={src} alt="Photo shared in this conversation" onError={() => setUnavailable(true)}/>
  </a>;
}
