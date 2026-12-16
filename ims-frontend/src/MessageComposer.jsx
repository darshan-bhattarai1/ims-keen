import { useRef, useState } from "react";
import { ImagePlus, Plus, ShoppingBag, X } from "lucide-react";
import api, { apiOrigin, messageOf } from "./api";
import { Button } from "./components";
import MessageProductPicker from "./MessageProductPicker";

const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const imageSrc = (url) => url?.startsWith("/") ? `${apiOrigin}${url}` : url;

export default function MessageComposer({
  products = [],
  initialProductId = "",
  busy = false,
  placeholder = "Write a message",
  submitLabel = "Send",
  onSend,
  onError,
}) {
  const [body, setBody] = useState("");
  const [productId, setProductId] = useState(initialProductId);
  const [imageUrl, setImageUrl] = useState("");
  const [attachmentMode, setAttachmentMode] = useState(initialProductId ? "product" : "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const fileInput = useRef(null);
  const hasAttachment = Boolean(productId || imageUrl);
  const canSend = Boolean(body.trim() || hasAttachment);

  function chooseProduct() {
    setAttachmentMode("product");
    setImageUrl("");
    setMenuOpen(false);
  }

  function choosePhoto() {
    setAttachmentMode("photo");
    setProductId("");
    setMenuOpen(false);
    fileInput.current?.click();
  }

  async function uploadPhoto(file) {
    if (!file) return;
    if (!allowedTypes.includes(file.type)) {
      onError("Choose a JPEG, PNG, WEBP, or GIF image.", "error");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      onError("Images must be 5 MB or smaller.", "error");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const { data } = await api.post("/uploads/message-image", formData);
      if (!data?.data?.url) throw new Error("The photo upload did not return an image URL.");
      setImageUrl(data.data.url);
    } catch (error) {
      onError(messageOf(error), "error");
    } finally {
      setUploading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!canSend || busy || sending || uploading) return;
    setSending(true);
    try {
      await onSend({
        body: body.trim() || (productId ? "Shared a product." : "Shared a photo."),
        ...(productId ? { productId } : {}),
        ...(imageUrl ? { imageUrl } : {}),
      });
      setBody("");
      setProductId("");
      setImageUrl("");
      setAttachmentMode("");
    } catch (error) {
      onError(messageOf(error), "error");
    } finally {
      setSending(false);
    }
  }

  return <form className="account-message-form message-composer" onSubmit={submit}>
    {attachmentMode === "product" && <MessageProductPicker products={products} value={productId} onChange={setProductId}/>}
    {attachmentMode === "photo" && <div className="message-photo-preview">
      {imageUrl
        ? <img src={imageSrc(imageUrl)} alt="Selected photo to send"/>
        : <span>{uploading ? "Uploading photo..." : "Choose a photo to attach"}</span>}
      {imageUrl && <button type="button" onClick={() => setImageUrl("")} aria-label="Remove photo"><X size={15}/></button>}
    </div>}
    <div className="message-composer-row">
      <div className="message-composer-attach">
        <button className="message-composer-plus" type="button" aria-label="Add attachment" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><Plus size={20} aria-hidden="true"/></button>
        {menuOpen && <div className="message-composer-menu" role="menu">
          <button type="button" role="menuitem" onClick={chooseProduct}><ShoppingBag size={15} aria-hidden="true"/>Product</button>
          <button type="button" role="menuitem" onClick={choosePhoto}><ImagePlus size={15} aria-hidden="true"/>Photo</button>
        </div>}
        <input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" tabIndex={-1} aria-hidden="true" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; uploadPhoto(file); }}/>
      </div>
      <textarea required={!hasAttachment} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} placeholder={placeholder}/>
      <Button type="submit" disabled={busy || sending || uploading || !canSend}>{uploading ? "Uploading..." : sending ? "Sending..." : submitLabel}</Button>
    </div>
  </form>;
}
