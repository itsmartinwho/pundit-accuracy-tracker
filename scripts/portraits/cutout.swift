import Vision
import CoreImage
import AppKit
// usage: cutout in out  -> PNG with the person cut out of the background, trimmed to the person; prints face box
let args = CommandLine.arguments
let url = URL(fileURLWithPath: args[1])
guard let ci0 = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else { print("no image"); exit(1) }
let ci = ci0.transformed(by: CGAffineTransform(translationX: -ci0.extent.origin.x, y: -ci0.extent.origin.y))
let ctx = CIContext()
let cg = ctx.createCGImage(ci, from: ci.extent)!
let handler = VNImageRequestHandler(cgImage: cg)
let face = VNDetectFaceRectanglesRequest()
let seg = VNGeneratePersonInstanceMaskRequest()
try handler.perform([face, seg])
let w = CGFloat(cg.width), h = CGFloat(cg.height)
guard let faces = face.results, let f = faces.max(by: { $0.boundingBox.width < $1.boundingBox.width }) else { print("no face"); exit(1) }
let fb = CGRect(x: f.boundingBox.minX * w, y: (1 - f.boundingBox.maxY) * h, width: f.boundingBox.width * w, height: f.boundingBox.height * h)
guard let obs = seg.results?.first else { print("no person"); exit(1) }
// pick the instance under the face centre
var pick = obs.allInstances
for i in obs.allInstances {
  let m = try obs.generateScaledMaskForImage(forInstances: IndexSet(integer: i), from: handler)
  CVPixelBufferLockBaseAddress(m, .readOnly)
  let bw = CVPixelBufferGetBytesPerRow(m) / 4
  let p = CVPixelBufferGetBaseAddress(m)!.assumingMemoryBound(to: Float32.self)
  let v = p[Int(fb.midY) * bw + Int(fb.midX)]
  CVPixelBufferUnlockBaseAddress(m, .readOnly)
  if v > 0.5 { pick = IndexSet(integer: i); break }
}
let buf = try obs.generateMaskedImage(ofInstances: pick, from: handler, croppedToInstancesExtent: false)
let out = CIImage(cvPixelBuffer: buf)
let rep = NSBitmapImageRep(cgImage: ctx.createCGImage(out, from: out.extent)!)
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
print("\(Int(w)) \(Int(h)) face \(Int(fb.minX)) \(Int(fb.minY)) \(Int(fb.width)) \(Int(fb.height))")
