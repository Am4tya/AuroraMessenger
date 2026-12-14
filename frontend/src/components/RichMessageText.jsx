import React, { useEffect, useMemo, useState } from "react";
import { LuExternalLink } from "react-icons/lu";
import { fetchLinkPreviewApi } from "../services/user.service";

// In-memory client cache so scrolling messages never refetches the same URL
const clientPreviewCache = new Map(); // url -> previewObj | null
const inFlightPreviews = new Map(); // url -> Promise

const URL_EXTRACT_REGEX = /(https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+)/i;

export const extractFirstUrl = (text = "") => {
  if (!text || typeof text !== "string") return null;
  // Strip spoiler segments before auto-extracting a preview card so spoilered links stay secret
  const withoutSpoilers = text.replace(/\|\|[\s\S]*?\|\|/g, "");
  const match = withoutSpoilers.match(URL_EXTRACT_REGEX);
  if (!match?.[1]) return null;
  const cleaned = match[1].replace(/[.,!?;:)\]]+$/, "");
  if (cleaned.length < 6) return null;
  return cleaned.startsWith("http") ? cleaned : `https://${cleaned}`;
};

export const maskSpoilersForPreview = (text = "") => {
  if (!text || typeof text !== "string") return text;
  return text.replace(/\|\|([^|]+)\|\|/g, "••••••");
};

const SpoilerPill = ({ children, isUserMessage, isDark }) => {
  const [revealed, setRevealed] = useState(false);

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((prev) => !prev);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setRevealed((prev) => !prev);
        }
      }}
      title={revealed ? "Click to hide spoiler" : "Click to reveal spoiler"}
      className={`inline-block px-1.5 py-[1px] rounded-md cursor-pointer transition-all duration-200 select-none ${
        revealed
          ? isUserMessage
            ? "bg-white/15"
            : isDark
              ? "bg-slate-700/70"
              : "bg-slate-200/70"
          : isUserMessage
            ? "bg-white/25 text-transparent hover:bg-white/30"
            : isDark
              ? "bg-slate-700 text-transparent hover:bg-slate-600"
              : "bg-slate-300 text-transparent hover:bg-slate-400/70"
      }`}
    >
      <span
        className={`transition-all duration-200 ${
          revealed ? "blur-0 opacity-100" : "blur-[5px] opacity-0"
        }`}
      >
        {children}
      </span>
    </span>
  );
};

// Highlight search query matches inside plain text segments
const renderSearchHighlights = (segment, highlightTerm, keyPrefix) => {
  if (!highlightTerm || !highlightTerm.trim()) return segment;
  const escaped = highlightTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = segment.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === highlightTerm.toLowerCase() ? (
      <mark
        key={`${keyPrefix}-h-${idx}`}
        className="bg-amber-300 text-slate-900 rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
};

// Render @mentions + clickable URLs inside plain text
const renderMentionsAndUrls = (
  segment,
  { isUserMessage, isDark, highlightTerm },
  keyPrefix,
) => {
  const tokenRegex =
    /(https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+|@[a-zA-Z0-9_.-]+)/gi;
  const parts = segment.split(tokenRegex);

  return parts.map((chunk, idx) => {
    if (!chunk) return null;

    if (/^(https?:\/\/|www\.)/i.test(chunk)) {
      const trailingMatch = chunk.match(/([.,!?;:)\]]+)$/);
      const trailing = trailingMatch ? trailingMatch[1] : "";
      const cleanUrl = trailing ? chunk.slice(0, -trailing.length) : chunk;
      const href = cleanUrl.startsWith("http")
        ? cleanUrl
        : `https://${cleanUrl}`;

      return (
        <React.Fragment key={`${keyPrefix}-u-${idx}`}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`underline underline-offset-2 break-all transition ${
              isUserMessage
                ? "text-sky-200 hover:text-white"
                : isDark
                  ? "text-sky-400 hover:text-sky-300"
                  : "text-indigo-600 hover:text-indigo-700"
            }`}
          >
            {renderSearchHighlights(cleanUrl, highlightTerm, `${keyPrefix}-ul-${idx}`)}
          </a>
          {trailing}
        </React.Fragment>
      );
    }

    if (/^@[a-zA-Z0-9_.-]+$/.test(chunk)) {
      return (
        <span
          key={`${keyPrefix}-m-${idx}`}
          className={`font-semibold rounded px-1 py-0.2 ${
            isUserMessage
              ? "bg-white/20 text-white"
              : isDark
                ? "bg-indigo-500/20 text-indigo-300"
                : "bg-indigo-50 text-indigo-600"
          }`}
        >
          {renderSearchHighlights(chunk, highlightTerm, `${keyPrefix}-mh-${idx}`)}
        </span>
      );
    }

    return (
      <React.Fragment key={`${keyPrefix}-t-${idx}`}>
        {renderSearchHighlights(chunk, highlightTerm, `${keyPrefix}-th-${idx}`)}
      </React.Fragment>
    );
  });
};

// Full inline chat formatter: ||spoiler||, **bold**, *italic*, ~~strike~~, `code`, @mentions, URLs
const RichMessageText = ({
  text,
  isUserMessage = false,
  isDark = false,
  highlightTerm = "",
}) => {
  if (!text || typeof text !== "string") return text || null;

  const pattern =
    /(\|\|[^|]+\|\||\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\*[^*\n]+\*)/g;
  const tokens = text.split(pattern);

  return (
    <>
      {tokens.map((tok, idx) => {
        if (!tok) return null;

        // Spoiler: ||secret||
        if (tok.startsWith("||") && tok.endsWith("||") && tok.length > 4) {
          const inner = tok.slice(2, -2);
          return (
            <SpoilerPill
              key={`sp-${idx}`}
              isUserMessage={isUserMessage}
              isDark={isDark}
            >
              {renderMentionsAndUrls(
                inner,
                { isUserMessage, isDark, highlightTerm },
                `spi-${idx}`,
              )}
            </SpoilerPill>
          );
        }

        // Inline code: `code`
        if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
          return (
            <code
              key={`cd-${idx}`}
              className={`px-1.5 py-0.5 rounded-md font-mono text-[12px] ${
                isUserMessage
                  ? "bg-black/25 text-white"
                  : isDark
                    ? "bg-slate-900/90 text-sky-300 border border-slate-700/70"
                    : "bg-slate-100 text-indigo-700 border border-slate-200/80"
              }`}
            >
              {tok.slice(1, -1)}
            </code>
          );
        }

        // Bold: **text**
        if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
          return (
            <strong key={`bd-${idx}`} className="font-bold">
              {renderMentionsAndUrls(
                tok.slice(2, -2),
                { isUserMessage, isDark, highlightTerm },
                `bdi-${idx}`,
              )}
            </strong>
          );
        }

        // Strikethrough: ~~text~~
        if (tok.startsWith("~~") && tok.endsWith("~~") && tok.length > 4) {
          return (
            <del key={`st-${idx}`} className="line-through opacity-80">
              {renderMentionsAndUrls(
                tok.slice(2, -2),
                { isUserMessage, isDark, highlightTerm },
                `sti-${idx}`,
              )}
            </del>
          );
        }

        // Italic: *text*
        if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
          return (
            <em key={`it-${idx}`} className="italic">
              {renderMentionsAndUrls(
                tok.slice(1, -1),
                { isUserMessage, isDark, highlightTerm },
                `iti-${idx}`,
              )}
            </em>
          );
        }

        return (
          <React.Fragment key={`pl-${idx}`}>
            {renderMentionsAndUrls(
              tok,
              { isUserMessage, isDark, highlightTerm },
              `pli-${idx}`,
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

export const LinkPreviewCard = ({ text, isUserMessage = false, isDark = false }) => {
  const url = useMemo(() => extractFirstUrl(text), [text]);
  const [preview, setPreview] = useState(() =>
    url && clientPreviewCache.has(url) ? clientPreviewCache.get(url) : null,
  );
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
    if (!url) {
      setPreview(null);
      return undefined;
    }

    if (clientPreviewCache.has(url)) {
      setPreview(clientPreviewCache.get(url));
      return undefined;
    }

    let active = true;
    let promise = inFlightPreviews.get(url);
    if (!promise) {
      promise = fetchLinkPreviewApi(url)
        .then((res) => {
          const data = res?.status === "success" ? res.data : null;
          clientPreviewCache.set(url, data || null);
          return data || null;
        })
        .catch(() => {
          clientPreviewCache.set(url, null);
          return null;
        })
        .finally(() => {
          inFlightPreviews.delete(url);
        });
      inFlightPreviews.set(url, promise);
    }

    promise.then((data) => {
      if (active) setPreview(data);
    });

    return () => {
      active = false;
    };
  }, [url]);

  if (!preview || (!preview.title && !preview.description)) return null;

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`mt-2 block rounded-xl overflow-hidden border transition max-w-[300px] ${
        isUserMessage
          ? "bg-black/20 border-white/15 hover:bg-black/25 text-white"
          : isDark
            ? "bg-slate-900/80 border-slate-700/80 hover:border-slate-600 text-slate-100"
            : "bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-900"
      }`}
    >
      {preview.image && !imgBroken && (
        <img
          src={preview.image}
          alt={preview.title || preview.domain}
          onError={() => setImgBroken(true)}
          className="w-full h-32 object-cover"
          loading="lazy"
        />
      )}
      <div className="p-2.5 space-y-1">
        <div className="flex items-center justify-between gap-1.5 text-[10.5px] opacity-75">
          <span className="inline-flex items-center gap-1.5 truncate">
            {preview.favicon && (
              <img
                src={preview.favicon}
                alt=""
                className="w-3.5 h-3.5 rounded-sm shrink-0"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            <span className="truncate font-medium">
              {preview.siteName || preview.domain}
            </span>
          </span>
          <LuExternalLink className="w-3 h-3 shrink-0 opacity-75" />
        </div>
        {preview.title && (
          <p className="text-xs font-semibold leading-snug line-clamp-2">
            {preview.title}
          </p>
        )}
        {preview.description && (
          <p className="text-[11px] opacity-75 leading-snug line-clamp-2">
            {preview.description}
          </p>
        )}
      </div>
    </a>
  );
};

export default RichMessageText;
