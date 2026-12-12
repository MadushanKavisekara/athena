
import * as React from "react"
import { Button } from "@/components/Button"
import { deleteAvatar, uploadAvatar } from "@/actions/profile"
import { Avatar } from "./Avatar"
import { StatusMessage, type Status } from "./StatusMessage"

/** Big enough to stay sharp at twice the largest size it is shown at. */
const OUTPUT_PX = 256

/** The photo was fine but saving it failed, so don't blame the file. */
const SAVE_FAILED = "Your photo couldn't be saved just now. Try again in a moment."

export function ProfilePhotoForm({
  name,
  email,
  src,
  hasUpload,
  hasGooglePhoto,
}: {
  name: string | null
  email: string
  src: string | null
  hasUpload: boolean
  hasGooglePhoto: boolean
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, setPending] = React.useState<"upload" | "remove" | null>(null)

  async function onFile(file: File) {
    setStatus(null)
    setPending("upload")
    try {
      let photo: Blob
      try {
        photo = await squareJpeg(file)
      } catch {
        setStatus({ ok: false, error: "That file couldn't be opened as a photo. Try a JPG or PNG." })
        return
      }
      const data = new FormData()
      data.set("photo", photo, "photo.jpg")
      setStatus(await uploadAvatar(data))
    } catch {
      setStatus({ ok: false, error: SAVE_FAILED })
    } finally {
      setPending(null)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  async function onRemove() {
    setStatus(null)
    setPending("remove")
    try {
      setStatus(await deleteAvatar())
    } catch {
      setStatus({ ok: false, error: SAVE_FAILED })
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar src={src} name={name} email={email} size={64} />
        <div className="min-w-0">
          <p className="truncate text-sm text-(--fg)">{name ?? email}</p>
          {name && <p className="truncate text-xs text-(--muted-2)">{email}</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void onFile(file)
          }}
        />
        <Button
          type="button"
          isLoading={pending === "upload"}
          disabled={pending !== null}
          onClick={() => inputRef.current?.click()}
        >
          {hasUpload ? "Change photo" : "Upload photo"}
        </Button>
        {hasUpload && (
          <Button
            type="button"
            variant="secondary"
            isLoading={pending === "remove"}
            disabled={pending !== null}
            onClick={onRemove}
          >
            {hasGooglePhoto ? "Use my Google photo" : "Remove photo"}
          </Button>
        )}
      </div>

      <p className="text-xs text-(--muted-2)">
        {hasUpload
          ? "Your uploaded photo shows in the account menu (top right) and on the People page."
          : hasGooglePhoto
            ? "This is your Google photo. Upload one to use a different picture here."
            : "Your Google photo appears here the next time you sign in, or upload one now."}{" "}
        Photos are cropped to a square from the centre.
      </p>

      <StatusMessage state={status} />
    </div>
  )
}

/** Crops the photo to a centred square and shrinks it, so uploads stay small. */
async function squareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement("canvas")
  canvas.width = OUTPUT_PX
  canvas.height = OUTPUT_PX
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Canvas unavailable")
  // JPEG has no transparency; a dark fill matches the app behind a PNG cut-out.
  context.fillStyle = "#2a2a2a"
  context.fillRect(0, 0, OUTPUT_PX, OUTPUT_PX)
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    OUTPUT_PX,
    OUTPUT_PX,
  )
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Encoding failed"))), "image/jpeg", 0.88),
  )
}
