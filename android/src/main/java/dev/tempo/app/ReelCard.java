package dev.tempo.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.util.TypedValue;
import android.view.View;

import java.util.Locale;

/** Decorative only. ReelCover owns the non-interactive window and clips it to the post. */
@SuppressLint("ViewConstructor") // Created only by ReelCover, never inflated from XML.
final class ReelCard extends View {
    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Drawable logo;
    private final Path sparkle = new Path();
    private final float dp;
    private final float sp;
    private final Typeface medium = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    private final String headline;
    private final String punchline;
    private final String brand;
    private final int grass;

    ReelCard(Context context, int index) {
        super(context);
        dp = getResources().getDisplayMetrics().density;
        sp = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 1, getResources().getDisplayMetrics());
        grass = context.getColor(R.color.grass);
        logo = context.getDrawable(R.drawable.ic_tempo);
        String[] jokes = getResources().getStringArray(R.array.reel_captions);
        String pair = jokes[Math.floorMod(index, jokes.length)];
        int split = pair.indexOf('\n');
        headline = split < 0 ? pair : pair.substring(0, split);
        punchline = split < 0 ? "" : pair.substring(split + 1);
        brand = context.getString(R.string.app_name).toUpperCase(Locale.ROOT);
        setBackgroundColor(0xff101410);
        ink.setTextAlign(Paint.Align.CENTER);
        sparkle.moveTo(0, -1);
        sparkle.quadTo(0.13f, -0.13f, 1, 0);
        sparkle.quadTo(0.13f, 0.13f, 0, 1);
        sparkle.quadTo(-0.13f, 0.13f, -1, 0);
        sparkle.quadTo(-0.13f, -0.13f, 0, -1);
        sparkle.close();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth(), h = getHeight();
        canvas.translate(w / 2, h / 2);
        boolean caption = h >= 120 * dp && w >= 190 * dp;
        boolean full = caption && h >= 210 * dp;
        float size = Math.min((full ? 64 : 44) * dp, Math.min(h * 0.68f, w * 0.34f));
        float type = Math.min(sp, Math.min(w / 290, h / (full ? 194 : 120)));
        float group = size + (caption ? (full ? 110 : 66) * type : 0);
        float y = -group / 2;
        mark(canvas, y + size / 2, size);
        if (!caption) return;
        y += size;
        ink.setLetterSpacing(0);
        line(canvas, headline, y + (full ? 42 : 31) * type, 21 * type, 0xfff4f8f2, Typeface.DEFAULT_BOLD);
        line(canvas, punchline, y + (full ? 70 : 55) * type, 17 * type, 0xffc2cbbf, Typeface.DEFAULT);
        if (full) {
            ink.setLetterSpacing(0.14f);
            line(canvas, brand, y + 108 * type, 11 * type, grass, medium);
        }
    }

    private void line(Canvas canvas, String text, float baseline, float size, int color, Typeface font) {
        ink.setTypeface(font);
        ink.setColor(color);
        ink.setTextSize(size);
        float available = getWidth() - 32 * dp;
        float length = ink.measureText(text);
        if (length > available) ink.setTextSize(size * available / length);
        canvas.drawText(text, 0, baseline, ink);
    }

    private void mark(Canvas canvas, float center, float size) {
        canvas.save();
        canvas.translate(0, center);
        canvas.rotate(-7);
        ink.setColor(grass);
        float r = size / 2;
        canvas.drawRoundRect(-r, -r, r, r, size * 0.30f, size * 0.30f, ink);
        // The adaptive launcher foreground has seven units of safe inset per side.
        int edge = Math.round(r * 54 / 40);
        logo.setBounds(-edge, -edge, edge, edge);
        logo.draw(canvas);
        canvas.restore();
        star(canvas, size * 0.83f, center - size * 0.38f, size * 0.13f);
        star(canvas, -size * 0.80f, center + size * 0.26f, size * 0.09f);
    }

    private void star(Canvas canvas, float x, float y, float radius) {
        canvas.save();
        canvas.translate(x, y);
        canvas.scale(radius, radius);
        canvas.drawPath(sparkle, ink);
        canvas.restore();
    }
}
