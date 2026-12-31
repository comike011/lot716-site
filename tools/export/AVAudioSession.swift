/// Stands in for the iPhone-only audio session so Sound.swift compiles on a Mac.
final class AVAudioSession {
    enum Category { case ambient }
    static func sharedInstance() -> AVAudioSession { AVAudioSession() }
    func setCategory(_ c: Category) throws {}
}
