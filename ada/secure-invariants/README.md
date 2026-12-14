# ElooGo Ada/SPARK financial invariants

Ada/SPARK is intentionally limited to properties where proof provides a concrete
benefit: non-negative monetary values, bounded quantities, safe line multiplication,
and overflow-free accumulation in minor currency units.

Run with GNATprove:

    gnatprove -P eloogo_secure_invariants.gpr --mode=prove --level=2 --report=all

These contracts complement (and do not replace) TypeScript input validation and
PostgreSQL CHECK constraints. The application continues to execute its business
logic in TypeScript/PostgreSQL; this package is the formal proof artifact.
