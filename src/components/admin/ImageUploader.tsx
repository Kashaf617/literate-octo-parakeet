"use client";
import { useRef, useState } from "react";
import { UploadCloud, CheckCircle, AlertCircle } from "lucide-react";

export default function ImageUploader({ 
  value, 
  onChange, 
  onUploadMultiple,
  label = "Banner Image",
  multiple = false
}: { 
  value?: string; 
  onChange?: (url: string) => void; 
  onUploadMultiple?: (urls: string[]) => void;
  label?: string;
  multiple?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function compressImageIfNeeded(file: File): Promise<File> {
    // Skip SVGs/GIFs or files already safely under 2.5MB
    if (file.type === "image/svg+xml" || file.type === "image/gif" || file.size <= 2.5 * 1024 * 1024) {
      return file;
    }

    return new Promise((resolve) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const MAX_DIM = 1600;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const tryEncode = (quality: number) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                resolve(file);
                return;
              }
              if (blob.size > 3.5 * 1024 * 1024 && quality > 0.55) {
                tryEncode(quality - 0.15);
                return;
              }
              const baseName = file.name.replace(/\.[^.]+$/, "");
              resolve(new File([blob], `${baseName}.webp`, { type: "image/webp" }));
            },
            "image/webp",
            quality
          );
        };
        tryEncode(0.88);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      };
      img.src = objectUrl;
    });
  }

  async function handleFiles(files: FileList | File[]) {
    const validFiles = Array.from(files).filter(f => 
      f.type.startsWith("image/") || 
      /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)
    );
    
    if (validFiles.length === 0) {
      const msg = "No valid image files selected (must be PNG, JPG, WEBP, GIF, or SVG)";
      setErrorMsg(msg);
      setUploadStatus("error");
      alert(msg);
      return;
    }
    
    setUploading(true);
    setUploadStatus("idle");
    setErrorMsg("");
    const uploadedUrls: string[] = [];

    for (const rawFile of validFiles) {
      const file = await compressImageIfNeeded(rawFile);

      if (file.size > 4.2 * 1024 * 1024) {
        const msg = `File "${file.name}" is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max 4MB for serverless upload.`;
        setErrorMsg(msg);
        setUploadStatus("error");
        alert(msg);
        continue;
      }

      const fd = new FormData();
      fd.append("file", file);
      
      try {
        const res = await fetch("/api/admin/upload", {
          method: "POST",
          body: fd,
          credentials: "include"
        });
        
        const rawText = await res.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }

        if (res.ok && data?.url) {
          uploadedUrls.push(data.url);
          if (onChange) onChange(data.url);
          setUploadStatus("success");
        } else {
          const errorText = data?.error || rawText || res.statusText || "Upload failed";
          const msg = `Upload failed (${res.status}): ${errorText}`;
          setErrorMsg(msg);
          setUploadStatus("error");
          alert(msg);
        }
      } catch (e: any) {
        const msg = `Network error: ${e.message}`;
        setErrorMsg(msg);
        setUploadStatus("error");
        alert(msg);
      }
    }
    
    if (onUploadMultiple && uploadedUrls.length > 0) {
      onUploadMultiple(uploadedUrls);
    }
    
    setUploading(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="admin-label">{label}</label>
      
      {/* Drag & Drop Zone */}
      <div 
        className={`relative border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center transition-all cursor-pointer ${
          isDragging ? 'border-[#0b1221] bg-[#0b1221]/5' : 
          uploadStatus === "error" ? 'border-red-300 bg-red-50' :
          uploadStatus === "success" ? 'border-green-400 bg-green-50' :
          'border-[#e2e8f0] bg-[#f8f9fa] hover:bg-[#0b1221]/5'
        }`}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length > 0) {
            handleFiles(multiple ? e.dataTransfer.files : [e.dataTransfer.files[0]]);
          }
        }}
        onClick={() => inputRef.current?.click()}
      >
        <input 
          ref={inputRef} 
          type="file" 
          accept="image/*" 
          multiple={multiple}
          className="hidden" 
          onChange={(e) => {
            if (e.target.files?.length) {
              handleFiles(multiple ? e.target.files : [e.target.files[0]]);
            }
          }} 
        />
        
        {uploading ? (
          <div className="text-sm font-bold text-[#64748b] animate-pulse">Uploading...</div>
        ) : uploadStatus === "success" ? (
          <div className="flex flex-col items-center gap-1">
            <CheckCircle className="w-8 h-8 text-green-500" />
            <span className="text-sm font-bold text-green-600">Uploaded successfully!</span>
            <span className="text-xs text-green-500">Click to upload another</span>
          </div>
        ) : uploadStatus === "error" ? (
          <div className="flex flex-col items-center gap-1 w-full overflow-hidden">
            <AlertCircle className="w-8 h-8 text-red-400 shrink-0" />
            <span className="text-xs font-bold text-red-500 text-center w-full break-all px-2">{errorMsg}</span>
            <span className="text-xs text-red-400">Click to try again</span>
          </div>
        ) : (
          <>
            <UploadCloud className={`w-10 h-10 mb-3 ${isDragging ? 'text-[#0b1221]' : 'text-[#94a3b8]'}`} />
            <p className="text-[13px] font-bold text-[#0b1221] mb-1">Click or drag image here</p>
            <p className="text-[11px] text-[#94a3b8]">PNG, JPG, WEBP (large images auto-optimized)</p>
          </>
        )}
      </div>

      {/* Preview and Manual URL Input */}
      <div className="flex items-center gap-3 mt-2">
        <div className="w-16 h-16 rounded-lg border border-[#e2e8f0] bg-[#f8f9fa] overflow-hidden shrink-0 relative">
          {value ? <img src={value} alt="Preview" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[#94a3b8] text-[10px]">Empty</div>}
        </div>
        <div className="flex-1">
          <input
            className="w-full text-[13px] border border-[#e2e8f0] rounded-lg p-2.5 outline-none focus:border-[#0b1221]"
            placeholder="Or paste an image URL directly"
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
