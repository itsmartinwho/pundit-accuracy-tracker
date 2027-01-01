import Vision
import CoreImage
import Foundation
// usage: face image...  -> one line each: file width height faceLeft faceTop faceWidth faceHeight eyesX eyesY chinY   (pixels, from the top left)
let ctx = CIContext()
for path in CommandLine.arguments.dropFirst() {
  guard let ci = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]), let cg = ctx.createCGImage(ci, from: ci.extent) else { continue }
  let r = VNDetectFaceLandmarksRequest()
  try? VNImageRequestHandler(cgImage: cg).perform([r])
  let size = CGSize(width: cg.width, height: cg.height)
  guard let f = r.results?.max(by: { $0.boundingBox.width < $1.boundingBox.width }), let m = f.landmarks else { print(path, "no face"); continue }
  let up = { (p: CGPoint) in CGPoint(x: p.x, y: size.height - p.y) }
  let eyes = ((m.leftEye?.pointsInImage(imageSize: size) ?? []) + (m.rightEye?.pointsInImage(imageSize: size) ?? [])).map(up)
  let chin = (m.faceContour?.pointsInImage(imageSize: size) ?? []).map(up).map(\.y).max() ?? 0
  let ex = eyes.map(\.x).reduce(0, +) / CGFloat(max(1, eyes.count)), ey = eyes.map(\.y).reduce(0, +) / CGFloat(max(1, eyes.count))
  let b = f.boundingBox
  print((path as NSString).lastPathComponent, cg.width, cg.height, Int(b.minX * size.width), Int((1 - b.maxY) * size.height), Int(b.width * size.width), Int(b.height * size.height), Int(ex), Int(ey), Int(chin))
}
