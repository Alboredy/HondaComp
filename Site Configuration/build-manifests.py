#!/usr/bin/env python3
"""Build static inventories for the GitHub Pages evidence viewer.

Run from the repository root. Generated JSON stays in Site Configuration;
original evidence files are read only and never changed.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import struct
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "Site Configuration"
CALLS = ROOT / "call recordings"
WHATSAPP = ROOT / "WhatsApp Chat"
OTHER = ROOT / "Non_WA_Media"
AUDIO_SUFFIXES = {".m4a", ".mp3", ".wav", ".aac", ".ogg"}


def site_version(paths: list[Path]) -> str:
    commit = os.environ.get("GITHUB_SHA")
    if not commit:
        try:
            commit = subprocess.check_output(
                ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True, stderr=subprocess.DEVNULL
            ).strip()
        except (OSError, subprocess.CalledProcessError):
            commit = ""
    if commit:
        return commit
    digest = hashlib.sha256()
    for path in sorted(paths):
        digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
        digest.update(str(path.stat().st_size).encode("ascii"))
    return digest.hexdigest()


def rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def m4a_duration(path: Path) -> float | None:
    """Read the MP4/M4A movie header duration (mvhd) without third-party tools."""
    try:
        data = path.read_bytes()
        cursor = 0
        while True:
            atom = data.find(b"mvhd", cursor)
            if atom < 0 or atom + 24 > len(data):
                return None
            version = data[atom + 4]
            if version == 0:
                scale_offset, duration_offset, duration_size = atom + 16, atom + 20, 4
            elif version == 1:
                scale_offset, duration_offset, duration_size = atom + 24, atom + 28, 8
            else:
                cursor = atom + 4
                continue
            if duration_offset + duration_size > len(data):
                cursor = atom + 4
                continue
            timescale = struct.unpack_from(">I", data, scale_offset)[0]
            duration = int.from_bytes(data[duration_offset:duration_offset + duration_size], "big")
            if timescale and duration:
                return round(duration / timescale, 3)
            cursor = atom + 4
    except OSError:
        return None


def call_key(path: Path, is_audio: bool) -> str | None:
    name = path.name
    if is_audio:
        match = re.search(r"_(\d{6})_(\d{6})\.[^.]+$", name, re.I)
        if not match:
            return None
        ymd, hms = match.groups()
        year = 2000 + int(ymd[:2])
        return f"{year:04d}-{ymd[2:4]}-{ymd[4:6]}_{hms}"
    match = re.search(r"(20\d{2}-\d{2}-\d{2})_(\d{6})", name)
    return f"{match.group(1)}_{match.group(2)}" if match else None


def transcript_summary(path: Path) -> str:
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    lines = text.splitlines()
    first_segment = next((i for i, line in enumerate(lines) if re.match(r"^\s*\[\d{1,2}:\d{2}", line)), len(lines))
    return "\n".join(lines[:first_segment]).strip()


def build_calls(paths: list[Path]) -> dict[str, Any]:
    audios = [p for p in CALLS.rglob("*") if p.is_file() and p.suffix.lower() in AUDIO_SUFFIXES]
    transcripts = [p for p in CALLS.rglob("*") if p.is_file() and p.suffix.lower() == ".txt"]
    transcript_by_key: dict[str, Path] = {}
    for path in transcripts:
        key = call_key(path, False)
        if key:
            transcript_by_key[key] = path
    records = []
    unmatched_audio = []
    for audio in audios:
        key = call_key(audio, True)
        transcript = transcript_by_key.get(key or "")
        if not key or not transcript:
            unmatched_audio.append(rel(audio))
            continue
        date, clock = key.split("_")
        records.append({
            "id": key.replace("-", "").replace(":", ""),
            "date": date,
            "time": f"{clock[:2]}:{clock[2:4]}:{clock[4:6]}",
            "audio": rel(audio),
            "transcript": rel(transcript),
            "audioName": audio.name,
            "transcriptName": transcript.name,
            "durationSeconds": m4a_duration(audio),
            "summary": transcript_summary(transcript),
        })
        paths.extend([audio, transcript])
    records.sort(key=lambda row: (row["date"], row["time"]), reverse=True)
    missing_transcripts = sorted(rel(p) for p in transcripts if call_key(p, False) not in {call_key(a, True) for a in audios})
    return {
        "version": site_version(paths),
        "callCount": len(records),
        "calls": records,
        "unmatchedAudio": unmatched_audio,
        "unmatchedTranscripts": missing_transcripts,
    }


def latest_chat_timestamp(path: Path) -> str:
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    matches = re.findall(
        r"(?m)^(\d{1,2})/(\d{1,2})/(\d{2,4}),\s(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([APap][Mm]))?\s-",
        text,
    )
    if not matches:
        return ""
    sample = next((item for item in matches if int(item[0]) > 12 or int(item[1]) > 12), matches[0])
    dmy = int(sample[0]) > 12 or (int(sample[0]) <= 12 and int(sample[1]) <= 12)
    last = matches[-1]
    day, month = (int(last[0]), int(last[1])) if dmy else (int(last[1]), int(last[0]))
    year = int(last[2])
    if year < 100:
        year += 2000 if year < 50 else 1900
    hour = int(last[3])
    if last[6]:
        hour = (hour % 12) + (12 if last[6].upper() == "PM" else 0)
    return f"{year:04d}-{month:02d}-{day:02d}T{hour:02d}:{int(last[4]):02d}:{int(last[5] or 0):02d}"


def build_whatsapp(paths: list[Path]) -> dict[str, Any]:
    all_files = sorted(p for p in WHATSAPP.rglob("*") if p.is_file())
    paths.extend(all_files)
    chats = [p for p in all_files if p.suffix.lower() == ".txt" and p.stat().st_size > 0]
    chats.sort(key=lambda p: (latest_chat_timestamp(p), p.name), reverse=True)
    media = [p for p in all_files if p not in chats]
    return {
        "version": site_version(paths),
        "chatCount": len(chats),
        "chats": [{"path": rel(p), "name": p.name, "sizeBytes": p.stat().st_size, "lastMessageAt": latest_chat_timestamp(p)} for p in chats],
        "media": [{"path": rel(p), "name": p.name, "sizeBytes": p.stat().st_size} for p in media],
    }


def classify(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"}: return "image"
    if ext == ".pdf": return "pdf"
    if ext in {".xls", ".xlsx", ".ods", ".csv"}: return "spreadsheet"
    if ext in {".txt", ".md", ".json", ".rtf"}: return "text"
    if ext in AUDIO_SUFFIXES | {".opus"}: return "audio"
    if ext in {".mp4", ".mov", ".webm", ".mkv"}: return "video"
    if ext in {".doc", ".docx", ".ppt", ".pptx"}: return "document"
    return "file"


def build_other(paths: list[Path]) -> dict[str, Any]:
    files = sorted(p for p in OTHER.rglob("*") if p.is_file())
    folders = sorted(p.relative_to(OTHER).as_posix() for p in OTHER.rglob("*") if p.is_dir())
    paths.extend(files)
    return {
        "version": site_version(paths),
        "folder": "Non_WA_Media",
        "fileCount": len(files),
        "folders": folders,
        "files": [{"path": rel(p), "name": p.name, "sizeBytes": p.stat().st_size, "type": classify(p)} for p in files],
    }


def write_json(name: str, data: dict[str, Any]) -> None:
    target = CONFIG / name
    target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")


def main() -> None:
    for folder in (CALLS, WHATSAPP, OTHER):
        if not folder.is_dir():
            raise SystemExit(f"Required evidence folder is missing: {folder.relative_to(ROOT)}")
    referenced: list[Path] = []
    calls = build_calls(referenced)
    whatsapp = build_whatsapp(referenced)
    other = build_other(referenced)
    write_json("call-recordings.json", calls)
    write_json("whatsapp-files.json", whatsapp)
    write_json("non-wa-files.json", other)
    print(f"calls={calls['callCount']} unmatched_audio={len(calls['unmatchedAudio'])} unmatched_transcripts={len(calls['unmatchedTranscripts'])}")
    print(f"whatsapp_exports={whatsapp['chatCount']} media={len(whatsapp['media'])} other_files={other['fileCount']} folders={len(other['folders'])}")


if __name__ == "__main__":
    main()
