package app.yedu.tower;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.net.*;
import java.util.Collections;

/** 网页不能直接读 Google Drive，由外壳代取。只取“知道链接的人可查看”的内容，不登入、不带任何账号信息。 */
class Drive {
    static final String PATH = MainActivity.HOME + "_drive/";
    static String list = "https://drive.google.com/embeddedfolderview?id=", file = "https://drive.usercontent.google.com/download?export=download&confirm=t&id=";

    /** 不是代取请求就返回 null，照常上网。地址只能由文件编号拼出来，不能指定别的网站。 */
    static WebResourceResponse answer(Uri u) {
        String s = u.toString();
        if (!s.startsWith(PATH)) return null;
        String what = u.getLastPathSegment(), id = u.getQueryParameter("id");
        boolean l = "list".equals(what);
        if (id == null || !id.matches("[A-Za-z0-9_-]{10,100}") || !l && !"file".equals(what)) return reply(400, "text/plain", null);
        try {
            HttpURLConnection c = (HttpURLConnection) new URL((l ? list : file) + id).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(40000);
            int code = c.getResponseCode();
            if (code != 200) { c.disconnect(); return reply(code >= 400 && code < 600 ? code : 502, "text/plain", null); }
            if (l && "accounts.google.com".equals(c.getURL().getHost())) { c.disconnect(); return reply(401, "text/plain", null); }
            return reply(200, l ? "text/html" : "application/octet-stream", c.getInputStream());
        } catch (IOException e) { return reply(504, "text/plain", null); }
    }
    static WebResourceResponse reply(int code, String type, InputStream in) {
        return new WebResourceResponse(type, "utf-8", code, code == 200 ? "OK" : "Error", Collections.singletonMap("Cache-Control", "no-store"), in == null ? new ByteArrayInputStream(new byte[0]) : in);
    }
}
