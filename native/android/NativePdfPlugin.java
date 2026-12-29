package app.margins.reader;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Draws PDF pages with Android's own renderer, off the UI thread. */
@CapacitorPlugin(name = "NativePdf")
public class NativePdfPlugin extends Plugin {
    // PdfRenderer is not thread safe: every access goes through this one thread
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Map<String, PdfRenderer> docs = new HashMap<>();

    private interface Job { void run() throws Exception; }

    private void submit(PluginCall call, Job job) {
        worker.execute(() -> {
            try {
                job.run();
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    private File dir() {
        File d = new File(getContext().getCacheDir(), "nativepdf");
        d.mkdirs();
        return d;
    }

    private String id(PluginCall call) throws IOException {
        String id = call.getString("id", "");
        if (!id.matches("[a-z0-9]+")) throw new IOException("bad id");
        return id;
    }

    @PluginMethod
    public void write(PluginCall call) {
        submit(call, () -> {
            File f = new File(dir(), id(call) + ".pdf");
            try (FileOutputStream out = new FileOutputStream(f, call.getBoolean("append", false))) {
                out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        submit(call, () -> {
            String id = id(call);
            ParcelFileDescriptor fd = ParcelFileDescriptor.open(new File(dir(), id + ".pdf"), ParcelFileDescriptor.MODE_READ_ONLY);
            docs.put(id, new PdfRenderer(fd)); // throws for encrypted or damaged files: the app then keeps PDF.js
            call.resolve();
        });
    }

    @PluginMethod
    public void render(PluginCall call) {
        submit(call, () -> {
            String id = id(call);
            PdfRenderer doc = docs.get(id);
            if (doc == null) throw new IOException("closed");
            int page = call.getInt("page", 1);
            int w = Math.max(1, Math.min(call.getInt("width", 1), 4096));
            int h = Math.max(1, Math.min(call.getInt("height", 1), 4096));
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            bmp.eraseColor(Color.WHITE);
            try (PdfRenderer.Page p = doc.openPage(page - 1)) {
                p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            }
            File f = new File(dir(), id + "-" + page + "-" + w + ".jpg");
            try (FileOutputStream out = new FileOutputStream(f)) {
                bmp.compress(Bitmap.CompressFormat.JPEG, 95, out);
            } finally {
                bmp.recycle();
            }
            JSObject res = new JSObject();
            res.put("path", f.getAbsolutePath());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        submit(call, () -> {
            String id = id(call);
            PdfRenderer doc = docs.remove(id);
            if (doc != null) doc.close();
            File[] files = dir().listFiles();
            if (files != null) for (File f : files) if (f.getName().startsWith(id)) f.delete();
            call.resolve();
        });
    }
}
