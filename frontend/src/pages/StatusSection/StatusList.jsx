import React from "react";
import formatTimestamp from "../../utils/formatTime";

const StatusList = ({ contact, onPreview, theme }) => {
  const isDark = theme === "dark";

  return (
    <div
      className={`flex items-center space-x-3.5 p-2.5 rounded-2xl cursor-pointer transition ${
        isDark ? "hover:bg-slate-800/80" : "hover:bg-slate-50"
      }`}
      onClick={onPreview}
    >
      <div className="relative shrink-0">
        <img
          src={contact?.avatar}
          alt={contact?.name}
          className="h-12 w-12 rounded-full object-cover"
        />
        <svg
          className="absolute -inset-0.5 w-[52px] h-[52px]"
          viewBox="0 0 100 100"
        >
          {contact?.statuses?.map((_, index) => {
            const circumference = 2 * Math.PI * 46;
            const segmentLength = circumference / contact.statuses.length;
            const offset = index * segmentLength;
            return (
              <circle
                key={index}
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke="#6366F1"
                strokeWidth="4.5"
                strokeDasharray={
                  contact.statuses.length > 1
                    ? `${segmentLength - 6} 6`
                    : `${circumference}`
                }
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              />
            );
          })}
        </svg>
      </div>
      <div className="min-w-0">
        <p className="font-semibold text-sm truncate">{contact?.name}</p>
        <p
          className={`text-xs ${
            isDark ? "text-slate-400" : "text-slate-500"
          }`}
        >
          {formatTimestamp(
            contact?.statuses?.[contact.statuses.length - 1]?.timestamp,
          )}
        </p>
      </div>
    </div>
  );
};

export default StatusList;
