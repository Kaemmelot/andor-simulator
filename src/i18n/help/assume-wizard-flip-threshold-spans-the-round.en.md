# Assumption: when the wizard flips

The wizard has to decide the moment a die is kept. The simulator flips when the gain right now is at least as large as the best gain it could still expect this round, from the rest of that hero's dice and from the heroes after him. That expectation is calculated exactly, never against dice that have not been rolled yet. A flip that gains nothing is never made.
