import React from "react";
import auroraLogoImg from "../assets/aurora-logo.png";

const AuroraLogo = ({ size = 40, showText = false, textClassName = "" }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <img
        src={auroraLogoImg}
        alt="Aurora Messenger"
        width={size}
        height={size}
        draggable={false}
        style={{ width: size, height: size }}
        className="shrink-0 object-contain drop-shadow-md rounded-[22%]"
      />
      {showText && (
        <span
          className={`font-extrabold tracking-tight text-xl bg-gradient-to-r from-indigo-400 via-sky-400 to-violet-400 bg-clip-text text-transparent ${textClassName}`}
        >
          Aurora
        </span>
      )}
    </div>
  );
};

export default AuroraLogo;
