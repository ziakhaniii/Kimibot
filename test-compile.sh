#!/bin/bash
echo "Testing TypeScript compilation..."
npx tsc --noEmit 2>&1 | head -50
