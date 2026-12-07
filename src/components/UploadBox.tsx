"use client";

import { useCallback, useState, useRef } from "react";

interface Props {
  onFile: (file: File) => void;
  disabled?: boolean;
}

export default function UploadBox({ onFile, disabled }: Props) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handle = useCallback(
    (file: File | null | undefined) => {
      if (!file || disabled) return;
      onFile(file);
    },
    [onFile, disabled]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      handle(e.dataTransfer.files[0]);
    },
    [handle]
  );

  const onPaste = useCallback(
    (e: React.ClipboardEvent) => {
      const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
      handle(item?.getAsFile());
    },
    [handle]
  );

  return (
    <div
      tabIndex={0}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onPaste={onPaste}
      onClick={() => !disabled && inputRef.current?.click()}
      className={`
        relative flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed
        cursor-pointer select-none transition-all duration-200 p-10 min-h-[220px]
        focus:outline-none focus:ring-2 focus:ring-indigo-500
        ${dragging ? "border-indigo-400 bg-indigo-900/20" : "border-gray-700 bg-[#141720] hover:border-gray-500 hover:bg-[#181c28]"}
        ${disabled ? "opacity-40 pointer-events-none" : ""}
      `}
    >
      <svg className="w-10 h-10 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
          d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
      </svg>
      <div className="text-center">
        <p className="text-gray-200 font-medium">Drop your chart here</p>
        <p className="text-gray-500 text-sm mt-1">or click / paste (Ctrl+V)</p>
        <p className="text-gray-600 text-xs mt-2">JPEG · PNG · WebP · max 4 MB</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => handle(e.target.files?.[0])}
      />
    </div>
  );
}
