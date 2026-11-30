// openapi: HouseModel. The admin's uploaded 3D model of their home.

import { ApiError, request } from './api'

export interface HouseModel {
  uploaded: boolean
  size?: number | null
  uploadedAt?: string | null
  maxBytes: number
}

export const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`

export const houseModelInfo = () => request<HouseModel>('GET', '/api/house-model')
export const removeHouseModel = () => request<void>('DELETE', '/api/house-model')

export async function downloadHouseModel(): Promise<ArrayBuffer> {
  const response = await fetch('/api/house-model/file', { credentials: 'same-origin' })
  if (!response.ok) throw new ApiError(response.status, `the model could not be downloaded (${response.status})`)
  return response.arrayBuffer()
}

/** Names an upload in the server log. Not crypto.randomUUID, which plain http on the home network does not have. */
export const newUploadId = () => Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('')

function failure(status: number, body: string): string {
  try {
    const message = (JSON.parse(body) as { error?: string }).error
    if (message) return message
  } catch {
    /* not from the service */
  }
  if (status === 0) return 'the connection dropped during the upload'
  if (status === 413) {
    return 'the file is too big for something between this device and the service (a proxy such as Cloudflare often stops uploads over 100 MB); the README says how to upload straight to the service'
  }
  return `the upload failed (${status})`
}

/** Upload with progress, which fetch cannot report. */
export function uploadHouseModel(file: File, uploadId: string, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', '/api/house-model')
    xhr.setRequestHeader('Content-Type', 'model/gltf-binary')
    xhr.setRequestHeader('X-Heat-Client', 'web')
    xhr.setRequestHeader('X-Upload-Id', uploadId)
    xhr.setRequestHeader('X-File-Name', file.name.replace(/[^ -~]/g, '?').slice(0, 100))
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => (xhr.status === 200 ? resolve() : reject(new ApiError(xhr.status, failure(xhr.status, xhr.responseText))))
    xhr.onerror = () => reject(new ApiError(0, failure(0, '')))
    xhr.send(file)
  })
}
