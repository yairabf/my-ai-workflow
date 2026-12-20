# EW-11.3 · Terminal diagnosis runtime failure recovery

**Branch** `feature/ew-11-3-terminal-diagnosis`

**Source** Qualified EW 1.5.0 candidate `c0488cc74f6c1e1fd00d97595c15ce8b81444e7a`

The reviewed EW 1.6.0 source `a42688113d3999e32d3c6c21134c5df1478d8f23`
preserves the EW-11.1 admission and EW-11.2 rejected-result contracts and
adds durable terminal failure recovery, independent supervisor reconciliation
and separate explicit replacement authorization.

Implementation and independent review have passed. See the [contract](../../engineering-workflows/mission/external-ci.md)
and [joint qualification record](../../docs/ew-1.6.0-qualification.md).
This branch is prepared for promotion review. Live replacement, broader
Feature 36 acceptance and installation upgrade remain open.
