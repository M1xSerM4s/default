using System;

// Hints can only schedule a fresh read, never authorize a navigation.
internal struct Activity
{
    public uint? Input;
    public long? LogTime;
}

internal sealed class Schedule
{
    const long Idle = 12000, MinInterval = 2250, Settle = 450;
    IntPtr lastWindow;
    Activity previous;
    long lastRead, blockedUntil;
    long? firstHint, latestHint, followUp;

    public void Reset()
    {
        lastWindow = IntPtr.Zero;
        firstHint = latestHint = followUp = null;
        // Never shorten the post-dispatch silence, even after focus or game changes.
    }

    public void Dispatched(long now)
    {
        Reset();
        blockedUntil = now + 10000;
    }

    public bool Silent(long now) => now < blockedUntil;
    public void ConfirmLater(long now) { followUp = now + 900; }

    public bool Due(long now, IntPtr window, Activity activity)
    {
        if (Silent(now)) return false;
        bool changed = (activity.Input.HasValue && activity.Input != previous.Input) ||
                       (activity.LogTime.HasValue && activity.LogTime != previous.LogTime);
        previous = activity;
        if (changed)
        {
            if (firstHint == null) firstHint = now;
            latestHint = now;
        }
        bool settled = now - latestHint >= Settle || now - firstHint >= MinInterval;
        if (window == lastWindow && now - lastRead < Idle &&
            !(now >= followUp) && !(settled && now - lastRead >= MinInterval))
            return false;
        lastWindow = window;
        lastRead = now;
        firstHint = latestHint = followUp = null;
        return true;
    }
}
