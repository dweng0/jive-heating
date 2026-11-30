import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { describe, reportError } from '@/lib/errorReports'
import { downloadHouseModel, houseModelInfo, megabytes, newUploadId, removeHouseModel, uploadHouseModel, type HouseModel } from '@/lib/houseModel'
import { genericHouse } from '@/house/genericHouse'
import { createViewer, parseGlb, webglSupport, type Shown, type Viewer } from '@/house/viewer'

const EFFECTS_KEY = 'house.gardenEffects'

function savedEffects() {
  try {
    return localStorage.getItem(EFFECTS_KEY) !== 'off'
  } catch {
    return true
  }
}

const isPhone = () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches

interface Problem {
  text: string
  /** The uploaded model is the trouble, so going back to the generic house would help */
  undo?: boolean
}

export function HousePage() {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [info, setInfo] = useState<HouseModel | null>(null)
  const [shown, setShown] = useState<(Shown & { model: 'generic' | 'uploaded' }) | null>(null)
  const [busy, setBusy] = useState<string | null>('Loading the house…')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [effects, setEffects] = useState(savedEffects)
  const [removing, setRemoving] = useState(false)
  const [reload, setReload] = useState(0)
  const [no3d, setNo3d] = useState(false)

  useEffect(() => {
    try {
      viewer.current = createViewer(host.current!, () => {
        reportError({ message: 'the 3D picture was lost', stage: 'context lost', webgl: webglSupport() })
        setProblem({ text: 'The house cannot be shown: this device lost the 3D picture, perhaps for lack of graphics memory. Reload to try again.', undo: true })
      })
    } catch (error) {
      reportError({ ...describe(error), stage: 'starting 3D', webgl: webglSupport() })
      setNo3d(true)
      setBusy(null)
      setProblem({ text: 'The house cannot be shown: this browser or device could not start 3D graphics (WebGL).' })
    }
    return () => {
      viewer.current?.dispose()
      viewer.current = null
    }
  }, [])

  useEffect(() => viewer.current?.setEffects(effects), [effects])

  // Show the uploaded model, or the generic house when there is none.
  useEffect(() => {
    let gone = false
    const load = async () => {
      let stage = 'asking for the model'
      let size: number | undefined
      try {
        const current = await houseModelInfo()
        if (gone) return
        setInfo(current)
        if (!viewer.current) return
        let model
        if (current.uploaded) {
          size = current.size ?? undefined
          stage = 'downloading'
          setBusy('Loading your model…')
          const data = await downloadHouseModel()
          stage = 'reading'
          model = await parseGlb(data)
        } else {
          model = genericHouse()
        }
        if (gone || !viewer.current) return
        stage = 'drawing'
        const result = viewer.current.show(model, isPhone())
        setShown({ ...result, model: current.uploaded ? 'uploaded' : 'generic' })
      } catch (error) {
        if (gone) return
        const told = describe(error)
        reportError({ ...told, stage, fileSize: size, uploadId: lastUpload.current, webgl: webglSupport() })
        setShown(null)
        setProblem({ text: `The house cannot be shown. It failed while ${stage}: ${told.message}`, undo: size != null })
      } finally {
        if (!gone) setBusy(null)
      }
    }
    void load()
    return () => {
      gone = true
    }
  }, [reload])

  const lastUpload = useRef<string | undefined>(undefined)

  const upload = useCallback(
    async (file: File) => {
      setProblem(null)
      const uploadId = newUploadId()
      lastUpload.current = uploadId
      try {
        if (info && file.size > info.maxBytes) {
          throw new Error(`the file is ${megabytes(file.size)}, over the limit of ${megabytes(info.maxBytes)}`)
        }
        setBusy('Uploading…')
        await uploadHouseModel(file, uploadId, (f) => setBusy(`Uploading… ${Math.round(f * 100)}%`))
        setReload((n) => n + 1)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        reportError({ message, stage: 'uploading', uploadId, fileSize: file.size, webgl: webglSupport() })
        setProblem({ text: `The model was not uploaded: ${message}. Upload id ${uploadId}.` })
        setBusy(null)
      }
    },
    [info],
  )

  const remove = async () => {
    setRemoving(false)
    try {
      await removeHouseModel()
      setProblem(null)
      setShown(null)
      lastUpload.current = undefined
      setReload((n) => n + 1)
    } catch (error) {
      setProblem({ text: `The model was not removed: ${error instanceof Error ? error.message : String(error)}` })
    }
  }

  const toggle = (on: boolean) => {
    setEffects(on)
    try {
      localStorage.setItem(EFFECTS_KEY, on ? 'on' : 'off')
    } catch {
      /* remembering is only a convenience */
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold tracking-tight">House</h1>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={effects} onCheckedChange={toggle} aria-label="Grass and pebbles" />
          Grass and pebbles
        </label>
        <Button variant="outline" disabled={busy != null} onClick={() => picker.current?.click()}>
          Upload model (GLB)
        </Button>
        {info?.uploaded && (
          <Button variant="ghost" disabled={busy != null} onClick={() => setRemoving(true)}>
            Remove model
          </Button>
        )}
        <input
          ref={picker}
          data-testid="house-file"
          type="file"
          accept=".glb,model/gltf-binary"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void upload(file)
          }}
        />
      </div>

      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <span className="mr-auto">{problem.text}</span>
          {problem.undo && (
            <>
              <Button size="sm" variant="outline" onClick={() => picker.current?.click()}>
                Upload another
              </Button>
              <Button size="sm" onClick={() => setRemoving(true)}>
                Use the generic house
              </Button>
            </>
          )}
        </div>
      )}

      <div
        data-testid="house-stage"
        data-model={shown?.model}
        data-grass={shown?.grass}
        data-pebbles={shown?.pebbles}
        data-textures={shown?.textures}
        data-effects={effects ? 'on' : 'off'}
        className={no3d ? 'hidden' : 'relative h-[70svh] min-h-80 overflow-hidden rounded-2xl border border-border/60 bg-muted'}
      >
        <div ref={host} className="absolute inset-0" />
        {busy && (
          <div role="status" className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-background/90 px-4 py-1.5 text-sm shadow">
            {busy}
          </div>
        )}
      </div>
      {!no3d && (
        <p className="text-sm text-muted-foreground">
          Drag to turn · pinch or scroll to zoom
          {shown?.model === 'generic' && ' · This is a made-up house. Upload a GLB model to see your own.'}
        </p>
      )}

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove your model?</DialogTitle>
            <DialogDescription>The file is deleted from the service and the generic house is shown.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoving(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void remove()}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
