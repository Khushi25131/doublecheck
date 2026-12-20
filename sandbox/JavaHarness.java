import java.io.*;
import java.lang.reflect.*;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/**
 * DoubleCheck Java harness. Runs INSIDE the sandbox.
 *
 * Runs many test inputs inside one JVM. Each test gets a fresh class loader,
 * so static fields in the candidate start clean every time (same as a new
 * process), without paying JVM start-up per test.
 *
 * args: mode(stdin|fn) candDir className method testsFile startIndex timeoutMs inPlace noOutput
 * Output: one JSON line per test on the real stdout.
 * If a test times out the harness prints a "tle" line and halts; the
 * supervisor (run-job.js) restarts it from the next index.
 */
public class JavaHarness {
    static PrintStream realOut;
    static final int MAX_OUT = 1 << 20;

    public static void main(String[] a) throws Exception {
        realOut = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
        String mode = a[0];
        Path candDir = Paths.get(a[1]);
        String cls = a[2];
        String method = a[3];
        String testsText = new String(Files.readAllBytes(Paths.get(a[4])), StandardCharsets.UTF_8);
        int start = Integer.parseInt(a[5]);
        long timeout = Long.parseLong(a[6]);
        int inPlace = Integer.parseInt(a[7]);
        boolean noOutput = a.length > 8 && "1".equals(a[8]);
        List<?> tests = (List<?>) new Json(testsText).parse();
        URL url = candDir.toUri().toURL();
        PrintStream nullErr = new PrintStream(OutputStream.nullOutputStream());

        for (int i = start; i < tests.size(); i++) {
            final String inputText = (String) tests.get(i);
            final URLClassLoader loader = new URLClassLoader(new URL[]{url}, ClassLoader.getPlatformClassLoader());
            final LimitedOut bout = new LimitedOut(MAX_OUT);
            final PrintStream ps = new PrintStream(bout, true, "UTF-8");
            final Object[] res = new Object[1];
            final Throwable[] err = new Throwable[1];
            final boolean[] isVoid = new boolean[1];
            final Object[][] argsHolder = new Object[1][];

            Runnable task;
            if (mode.equals("stdin")) {
                final String input = (String) new Json(inputText).parse();
                System.setIn(new ByteArrayInputStream(input.getBytes(StandardCharsets.UTF_8)));
                task = () -> {
                    try {
                        Class<?> c = Class.forName(cls, true, loader);
                        Method m = c.getMethod("main", String[].class);
                        m.setAccessible(true);
                        m.invoke(null, (Object) new String[0]);
                    } catch (InvocationTargetException e) {
                        err[0] = e.getCause() == null ? e : e.getCause();
                    } catch (Throwable e) {
                        err[0] = e;
                    }
                };
            } else {
                final Object rawArgs = new Json(inputText).parse();
                task = () -> {
                    try {
                        Class<?> c = loader.loadClass(cls);
                        List<?> raw = (List<?>) rawArgs;
                        Method m = findMethod(c, method, raw.size());
                        if (m == null) throw new NoSuchMethodException("Method " + method + " with " + raw.size() + " parameters was not found in class " + cls);
                        m.setAccessible(true);
                        Object inst = null;
                        if (!Modifier.isStatic(m.getModifiers())) {
                            Constructor<?> k = c.getDeclaredConstructor();
                            k.setAccessible(true);
                            inst = k.newInstance();
                        }
                        Type[] pts = m.getGenericParameterTypes();
                        Object[] args = new Object[pts.length];
                        for (int j = 0; j < pts.length; j++) args[j] = convert(raw.get(j), pts[j]);
                        argsHolder[0] = args;
                        isVoid[0] = m.getReturnType() == void.class;
                        res[0] = m.invoke(inst, args);
                    } catch (InvocationTargetException e) {
                        err[0] = e.getCause() == null ? e : e.getCause();
                    } catch (Throwable e) {
                        err[0] = e;
                    }
                };
            }

            System.setOut(ps);
            System.setErr(nullErr);
            Thread t = new Thread(null, task, "dc-main", 256L << 20);
            t.setDaemon(true);
            long t0 = System.nanoTime();
            t.start();
            t.join(timeout);
            long ms = (System.nanoTime() - t0) / 1_000_000L;
            if (t.isAlive()) {
                emit(i, "tle", ms, null, null, -1);
                realOut.flush();
                Runtime.getRuntime().halt(0);
            }
            ps.flush();
            if (err[0] != null) {
                Throwable e = err[0];
                emit(i, "re", ms, null, describe(e), findLine(e, loader));
            } else if (bout.overflow) {
                emit(i, "ole", ms, null, "Output limit exceeded", -1);
            } else {
                String out;
                if (mode.equals("stdin")) {
                    out = new String(bout.toByteArray(), StandardCharsets.UTF_8);
                } else {
                    StringBuilder sb = new StringBuilder();
                    Object v = res[0];
                    if (isVoid[0]) {
                        Object[] args = argsHolder[0];
                        int idx = inPlace >= 0 ? inPlace : 0;
                        v = (args != null && idx < args.length) ? args[idx] : null;
                    }
                    serialize(v, sb);
                    out = sb.toString();
                }
                emit(i, "ok", ms, noOutput ? null : out, null, -1);
            }
            try { loader.close(); } catch (IOException ignored) { }
        }
        realOut.flush();
    }

    static Method findMethod(Class<?> c, String name, int n) {
        Method best = null;
        for (Class<?> k = c; k != null && k != Object.class; k = k.getSuperclass()) {
            for (Method m : k.getDeclaredMethods()) {
                if (!m.getName().equals(name) || m.getParameterCount() != n || m.isSynthetic()) continue;
                if (best == null || (Modifier.isPublic(m.getModifiers()) && !Modifier.isPublic(best.getModifiers()))) best = m;
            }
            if (best != null) return best;
        }
        return null;
    }

    static String describe(Throwable e) {
        String msg = e.getMessage();
        String s = e.getClass().getSimpleName() + (msg == null ? "" : ": " + msg);
        if (e instanceof StackOverflowError) s = "StackOverflowError (recursion too deep or infinite recursion)";
        if (s.length() > 500) s = s.substring(0, 500);
        return s;
    }

    static int findLine(Throwable e, ClassLoader loader) {
        for (StackTraceElement el : e.getStackTrace()) {
            if (el.getLineNumber() <= 0) continue;
            try {
                Class<?> k = Class.forName(el.getClassName(), false, loader);
                if (k.getClassLoader() == loader) return el.getLineNumber();
            } catch (Throwable ignored) { }
        }
        return -1;
    }

    static void emit(int i, String status, long ms, String out, String err, int line) {
        StringBuilder sb = new StringBuilder(64 + (out == null ? 0 : out.length()));
        sb.append("{\"i\":").append(i).append(",\"status\":\"").append(status).append("\",\"ms\":").append(ms);
        if (out != null) { sb.append(",\"out\":"); quote(out, sb); }
        if (err != null) { sb.append(",\"err\":"); quote(err, sb); }
        if (line > 0) sb.append(",\"line\":").append(line);
        sb.append('}');
        realOut.println(sb);
    }

    // ------------------------------------------------------------ conversion
    static Object convert(Object j, Type t) throws Exception {
        if (t instanceof WildcardType) {
            Type[] ub = ((WildcardType) t).getUpperBounds();
            return convert(j, ub.length > 0 ? ub[0] : Object.class);
        }
        if (t instanceof ParameterizedType) {
            ParameterizedType pt = (ParameterizedType) t;
            Class<?> raw = (Class<?>) pt.getRawType();
            Type arg0 = pt.getActualTypeArguments().length > 0 ? pt.getActualTypeArguments()[0] : Object.class;
            if (j == null) return null;
            if (Map.class.isAssignableFrom(raw)) {
                Type arg1 = pt.getActualTypeArguments()[1];
                Map<Object, Object> m = new LinkedHashMap<>();
                if (j instanceof Map) for (Map.Entry<?, ?> e : ((Map<?, ?>) j).entrySet()) m.put(convert(e.getKey(), arg0), convert(e.getValue(), arg1));
                return m;
            }
            Collection<Object> col = newCollection(raw);
            for (Object e : (List<?>) j) col.add(convert(e, arg0));
            return col;
        }
        Class<?> c = (Class<?>) t;
        if (j == null) {
            if (c.isPrimitive()) throw new IllegalArgumentException("null passed for primitive parameter " + c);
            return null;
        }
        if (c == int.class || c == Integer.class) return num(j).intValue();
        if (c == long.class || c == Long.class) return num(j).longValue();
        if (c == double.class || c == Double.class) return num(j).doubleValue();
        if (c == float.class || c == Float.class) return num(j).floatValue();
        if (c == short.class || c == Short.class) return num(j).shortValue();
        if (c == byte.class || c == Byte.class) return num(j).byteValue();
        if (c == boolean.class || c == Boolean.class) return (Boolean) j;
        if (c == char.class || c == Character.class) return (j instanceof String) ? ((String) j).charAt(0) : (char) num(j).intValue();
        if (c == String.class) return (j instanceof String) ? j : String.valueOf(j);
        if (c == BigInteger.class) return new BigInteger(j.toString());
        if (c.isArray()) {
            List<?> l = (List<?>) j;
            Object arr = Array.newInstance(c.getComponentType(), l.size());
            for (int i = 0; i < l.size(); i++) Array.set(arr, i, convert(l.get(i), c.getComponentType()));
            return arr;
        }
        if (c.getSimpleName().equals("ListNode")) return buildList((List<?>) j, c);
        if (c.getSimpleName().equals("TreeNode")) return buildTree((List<?>) j, c);
        if (Collection.class.isAssignableFrom(c) || c == Iterable.class) {
            Collection<Object> col = newCollection(c);
            for (Object e : (List<?>) j) col.add(rawNum(e));
            return col;
        }
        return rawNum(j);
    }

    static Collection<Object> newCollection(Class<?> raw) {
        if (Set.class.isAssignableFrom(raw)) return raw == TreeSet.class || SortedSet.class.isAssignableFrom(raw) ? new TreeSet<>() : new LinkedHashSet<>();
        if (raw == LinkedList.class) return new LinkedList<>();
        if (Deque.class.isAssignableFrom(raw) || Queue.class.isAssignableFrom(raw)) return raw == PriorityQueue.class ? new PriorityQueue<>() : new ArrayDeque<>();
        return new ArrayList<>();
    }

    static Object rawNum(Object j) {
        if (j instanceof Long) {
            long v = (Long) j;
            if (v >= Integer.MIN_VALUE && v <= Integer.MAX_VALUE) return (int) v;
        }
        return j;
    }

    static Number num(Object j) {
        if (j instanceof Number) return (Number) j;
        if (j instanceof Boolean) return ((Boolean) j) ? 1 : 0;
        if (j instanceof String) return new BigDecimal((String) j);
        throw new IllegalArgumentException("expected a number but got " + j);
    }

    static Object newNode(Class<?> c, Object val) throws Exception {
        Field vf = c.getDeclaredField("val");
        vf.setAccessible(true);
        Object conv = convert(val, vf.getGenericType());
        Object node;
        try {
            Constructor<?> k = c.getDeclaredConstructor(vf.getType());
            k.setAccessible(true);
            node = k.newInstance(conv);
        } catch (NoSuchMethodException e) {
            Constructor<?> k = c.getDeclaredConstructor();
            k.setAccessible(true);
            node = k.newInstance();
        }
        vf.set(node, conv);
        return node;
    }

    static Object buildList(List<?> l, Class<?> c) throws Exception {
        Field nf = c.getDeclaredField("next");
        nf.setAccessible(true);
        Object head = null;
        for (int i = l.size() - 1; i >= 0; i--) {
            Object n = newNode(c, l.get(i));
            nf.set(n, head);
            head = n;
        }
        return head;
    }

    static Object buildTree(List<?> l, Class<?> c) throws Exception {
        if (l.isEmpty() || l.get(0) == null) return null;
        Field lf = c.getDeclaredField("left"), rf = c.getDeclaredField("right");
        lf.setAccessible(true);
        rf.setAccessible(true);
        Object root = newNode(c, l.get(0));
        ArrayDeque<Object> q = new ArrayDeque<>();
        q.add(root);
        int i = 1;
        while (!q.isEmpty() && i < l.size()) {
            Object node = q.poll();
            if (i < l.size()) { Object v = l.get(i++); if (v != null) { Object ch = newNode(c, v); lf.set(node, ch); q.add(ch); } }
            if (i < l.size()) { Object v = l.get(i++); if (v != null) { Object ch = newNode(c, v); rf.set(node, ch); q.add(ch); } }
        }
        return root;
    }

    // ------------------------------------------------------------ serialization
    static void serialize(Object o, StringBuilder sb) throws Exception {
        if (o == null) { sb.append("null"); return; }
        if (o instanceof Integer || o instanceof Long || o instanceof Short || o instanceof Byte || o instanceof BigInteger) { sb.append(o.toString()); return; }
        if (o instanceof Double || o instanceof Float) {
            double d = ((Number) o).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) quote(Double.toString(d), sb);
            else sb.append(Double.toString(d));
            return;
        }
        if (o instanceof BigDecimal) { sb.append(((BigDecimal) o).toPlainString()); return; }
        if (o instanceof Boolean) { sb.append(o.toString()); return; }
        if (o instanceof Character) { quote(o.toString(), sb); return; }
        if (o instanceof CharSequence) { quote(o.toString(), sb); return; }
        Class<?> c = o.getClass();
        if (c.isArray()) {
            sb.append('[');
            int n = Array.getLength(o);
            for (int i = 0; i < n; i++) { if (i > 0) sb.append(','); serialize(Array.get(o, i), sb); }
            sb.append(']');
            return;
        }
        if (o instanceof Map) {
            TreeMap<String, Object> m = new TreeMap<>();
            for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) m.put(String.valueOf(e.getKey()), e.getValue());
            sb.append('{');
            boolean first = true;
            for (Map.Entry<String, Object> e : m.entrySet()) {
                if (!first) sb.append(',');
                first = false;
                quote(e.getKey(), sb);
                sb.append(':');
                serialize(e.getValue(), sb);
            }
            sb.append('}');
            return;
        }
        if (o instanceof Iterable) {
            sb.append('[');
            boolean first = true;
            for (Object e : (Iterable<?>) o) { if (!first) sb.append(','); first = false; serialize(e, sb); }
            sb.append(']');
            return;
        }
        String sn = c.getSimpleName();
        if (sn.equals("ListNode")) {
            Field vf = c.getDeclaredField("val"), nf = c.getDeclaredField("next");
            vf.setAccessible(true);
            nf.setAccessible(true);
            sb.append('[');
            int count = 0;
            for (Object cur = o; cur != null; cur = nf.get(cur)) {
                if (++count > 1_000_000) { sb.setLength(0); quote("<cycle or list too long>", sb); return; }
                if (count > 1) sb.append(',');
                serialize(vf.get(cur), sb);
            }
            sb.append(']');
            return;
        }
        if (sn.equals("TreeNode")) {
            Field vf = c.getDeclaredField("val"), lf = c.getDeclaredField("left"), rf = c.getDeclaredField("right");
            vf.setAccessible(true);
            lf.setAccessible(true);
            rf.setAccessible(true);
            List<String> out = new ArrayList<>();
            List<Object> level = new ArrayList<>();
            level.add(o);
            int count = 0;
            // BFS that also records nulls (ArrayDeque refuses nulls, so use a list)
            int h = 0;
            while (h < level.size()) {
                Object node = level.get(h++);
                if (++count > 2_000_000) { sb.setLength(0); quote("<cycle or tree too large>", sb); return; }
                if (node == null) { out.add("null"); continue; }
                StringBuilder v = new StringBuilder();
                serialize(vf.get(node), v);
                out.add(v.toString());
                level.add(lf.get(node));
                level.add(rf.get(node));
            }
            while (!out.isEmpty() && out.get(out.size() - 1).equals("null")) out.remove(out.size() - 1);
            sb.append('[').append(String.join(",", out)).append(']');
            return;
        }
        quote(o.toString(), sb);
    }

    static void quote(String s, StringBuilder sb) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                default:
                    if (ch < 0x20) sb.append(String.format("\\u%04x", (int) ch));
                    else sb.append(ch);
            }
        }
        sb.append('"');
    }

    static final class LimitedOut extends ByteArrayOutputStream {
        final int limit;
        boolean overflow = false;
        LimitedOut(int limit) { this.limit = limit; }
        @Override public synchronized void write(int b) { if (count >= limit) { overflow = true; return; } super.write(b); }
        @Override public synchronized void write(byte[] b, int off, int len) {
            if (count + len > limit) { overflow = true; len = Math.max(0, limit - count); }
            super.write(b, off, len);
        }
    }

    // ------------------------------------------------------------ tiny JSON parser
    static final class Json {
        final String s;
        int p = 0;
        Json(String s) { this.s = s; }
        Object parse() {
            Object v = value();
            ws();
            if (p != s.length()) throw new IllegalArgumentException("trailing characters in JSON at " + p);
            return v;
        }
        void ws() { while (p < s.length() && Character.isWhitespace(s.charAt(p))) p++; }
        Object value() {
            ws();
            if (p >= s.length()) throw new IllegalArgumentException("unexpected end of JSON");
            char c = s.charAt(p);
            if (c == '{') return obj();
            if (c == '[') return arr();
            if (c == '"') return str();
            if (s.startsWith("true", p)) { p += 4; return Boolean.TRUE; }
            if (s.startsWith("false", p)) { p += 5; return Boolean.FALSE; }
            if (s.startsWith("null", p)) { p += 4; return null; }
            return number();
        }
        Map<String, Object> obj() {
            Map<String, Object> m = new LinkedHashMap<>();
            p++;
            ws();
            if (s.charAt(p) == '}') { p++; return m; }
            while (true) {
                ws();
                String k = str();
                ws();
                if (s.charAt(p) != ':') throw new IllegalArgumentException("expected : at " + p);
                p++;
                m.put(k, value());
                ws();
                char c = s.charAt(p++);
                if (c == '}') return m;
                if (c != ',') throw new IllegalArgumentException("expected , or } at " + (p - 1));
            }
        }
        List<Object> arr() {
            List<Object> l = new ArrayList<>();
            p++;
            ws();
            if (s.charAt(p) == ']') { p++; return l; }
            while (true) {
                l.add(value());
                ws();
                char c = s.charAt(p++);
                if (c == ']') return l;
                if (c != ',') throw new IllegalArgumentException("expected , or ] at " + (p - 1));
            }
        }
        String str() {
            if (s.charAt(p) != '"') throw new IllegalArgumentException("expected string at " + p);
            p++;
            StringBuilder sb = new StringBuilder();
            while (true) {
                char c = s.charAt(p++);
                if (c == '"') return sb.toString();
                if (c == '\\') {
                    char e = s.charAt(p++);
                    switch (e) {
                        case 'n': sb.append('\n'); break;
                        case 't': sb.append('\t'); break;
                        case 'r': sb.append('\r'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'u': sb.append((char) Integer.parseInt(s.substring(p, p + 4), 16)); p += 4; break;
                        default: sb.append(e);
                    }
                } else sb.append(c);
            }
        }
        Object number() {
            int st = p;
            while (p < s.length() && "+-0123456789.eE".indexOf(s.charAt(p)) >= 0) p++;
            String t = s.substring(st, p);
            if (t.isEmpty()) throw new IllegalArgumentException("bad JSON value at " + st);
            if (t.indexOf('.') >= 0 || t.indexOf('e') >= 0 || t.indexOf('E') >= 0) return Double.parseDouble(t);
            try { return Long.parseLong(t); } catch (NumberFormatException ex) { return new BigInteger(t); }
        }
    }
}
