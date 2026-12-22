import { useEffect, useState } from "react";
import { fetchTutorBlob, tutorImagePath } from "../../../../api/aiTutorApi.js";

/**
 * Slayd rasmi. Rasmlar faqat egasiga ochiq (token bilan) — shuning uchun oddiy <img src>
 * o'rniga blob olinib, vaqtinchalik object URL ko'rsatiladi.
 */
export default function TutorImage({ sessionId, image, caption }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!image?.materialId) return undefined;
    const controller = new AbortController();
    let objectUrl = "";
    fetchTutorBlob(tutorImagePath(sessionId, image.materialId, image.imageId || image.id), { signal: controller.signal })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sessionId, image?.materialId, image?.imageId, image?.id]);

  if (failed) return null;
  return (
    <figure className="tutor-image">
      {url ? (
        <img src={url} alt={image.description || caption || "Slayd rasmi"} loading="lazy" decoding="async" />
      ) : (
        <div className="tutor-image__placeholder skeleton" aria-hidden="true" />
      )}
      {(caption || image.description) && (
        <figcaption>{[image.description, caption].filter(Boolean).join(" · ")}</figcaption>
      )}
    </figure>
  );
}
