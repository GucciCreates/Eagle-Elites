package com.eagleselitepk.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;

/** Lets a student take the photo there and then. Left alone, Android offers only pictures already on the phone. */
class PhotoChooser extends BridgeWebChromeClient {

    private final Context context;
    private final ActivityResultLauncher<Intent> launcher;
    private ValueCallback<Uri[]> waiting;
    private File photo;

    PhotoChooser(Bridge bridge) {
        super(bridge);
        context = bridge.getContext();
        launcher = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), (result) -> {
            if (waiting == null) return;
            Uri[] picked = null;
            if (result.getResultCode() == Activity.RESULT_OK) {
                Intent data = result.getData();
                if (data != null && data.getData() != null) picked = new Uri[] { data.getData() };
                else if (photo != null && photo.length() > 0) picked = new Uri[] { shared(photo) };
            }
            waiting.onReceiveValue(picked);
            waiting = null;
        });
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        boolean pictures = Arrays.asList(params.getAcceptTypes()).contains("image/*");
        if (!pictures || camera.resolveActivity(context.getPackageManager()) == null) return super.onShowFileChooser(view, callback, params);
        try {
            photo = emptyPhoto();
        } catch (IOException noRoom) {
            return super.onShowFileChooser(view, callback, params);
        }

        Uri uri = shared(photo);
        camera.putExtra(MediaStore.EXTRA_OUTPUT, uri);
        camera.setClipData(ClipData.newRawUri("", uri));
        camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);

        Intent files = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
        files.setType(params.getAcceptTypes().length == 1 ? "image/*" : "*/*");
        files.putExtra(Intent.EXTRA_MIME_TYPES, params.getAcceptTypes());

        waiting = callback;
        launcher.launch(Intent.createChooser(files, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera }));
        return true;
    }

    private Uri shared(File file) {
        return FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
    }

    /** One photo at a time: the last one, perhaps of an ID card, is not left on the phone. */
    private File emptyPhoto() throws IOException {
        File folder = new File(context.getCacheDir(), "photos");
        folder.mkdirs();
        File[] old = folder.listFiles();
        if (old != null) for (File file : old) file.delete();
        return File.createTempFile("photo-", ".jpg", folder);
    }
}
