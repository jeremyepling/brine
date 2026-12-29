package dev.worldstudio.pack;

// Only the executor can confirm a mutation. A reply or a successful file write cannot.
record Outcome(String status, String message) {
    static Outcome applied(String message) { return new Outcome("applied", message); }
    static Outcome answered(String message) { return new Outcome("answered", message); }
    static Outcome refused(String message) { return new Outcome("refused", message); }
    static Outcome failed(String message) { return new Outcome("failed", message); }
}
