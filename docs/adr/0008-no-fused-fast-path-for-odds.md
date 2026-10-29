# No fused fast path for odds runs

All three modes run the same generator-driven code path, including `odds`, which simulates thousands of fights where nobody ever pauses. A fused, non-suspending implementation for `odds` was refused, first provisionally and then permanently once measured. Suspension costs about 3.7 % of a contested run on a phone (16.5 ns per suspension), which is inside the run-to-run spread. A second implementation of the rules, with the differential test it would need, cannot pay for itself out of 3.7 %. The figure was measured synthetically and scaled by the real yield count, without writing the rules twice.

Source: [Performance budget](../../.scratch/andor-simulator/issues/17-performance-budget.md)
