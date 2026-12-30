// Local-only fixture for the macOS cold accessibility-tree test.
import Cocoa
import WebKit

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSMakeRect(200, 300, 480, 160),
                      styleMask: [.titled], backing: .buffered, defer: false)
window.title = "Purl · temporary editor"
let view = WKWebView(frame: window.contentView!.bounds)
window.contentView!.addSubview(view)
func focus(_ id: String) {
    view.evaluateJavaScript("document.getElementById('\(id)').focus(); document.activeElement.id") {
        result, _ in
        print(result ?? "failed")
        fflush(stdout)
    }
}

final class Ready: NSObject, WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.makeKeyAndOrderFront(nil)
        app.activate(ignoringOtherApps: true)
        window.makeFirstResponder(webView)
        focus("first")
    }
}
let ready = Ready()
view.navigationDelegate = ready
view.loadHTMLString("""
    <div id="first" role="textbox" aria-multiline="true" contenteditable="true">One</div>
    <div id="second" role="textbox" aria-multiline="true" contenteditable="true">Two</div>
    """, baseURL: nil)

DispatchQueue.global().async {
    while readLine() != nil {
        DispatchQueue.main.async { focus("second") }
    }
    exit(0)
}
DispatchQueue.main.asyncAfter(deadline: .now() + 15) { exit(1) }
app.run()
