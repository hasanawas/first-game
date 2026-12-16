#!/usr/bin/env bash
# One-time setup so GitHub can upload Coin Clash to Google Play WITHOUT a key file.
# Run it in Google Cloud Shell (the >_ button at the top of console.cloud.google.com)
# with your coin-clash project selected. It is safe to run more than once.
set -euo pipefail
REPO="hasanawas/first-game"
PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
if [ -z "$PROJECT_ID" ]; then
  echo "No project selected. Run:  gcloud config set project YOUR-PROJECT-ID   then run this again."; exit 1
fi
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="github-play-upload@${PROJECT_ID}.iam.gserviceaccount.com"

echo "== Turning on the Google APIs (takes a minute)"
gcloud services enable androidpublisher.googleapis.com iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com --project "$PROJECT_ID"

echo "== Making sure the robot account exists"
gcloud iam service-accounts describe "$SA" --project "$PROJECT_ID" >/dev/null 2>&1 || \
  gcloud iam service-accounts create github-play-upload --display-name "GitHub Play upload" --project "$PROJECT_ID"

echo "== Letting GitHub sign in (only from $REPO)"
gcloud iam workload-identity-pools describe github --location global --project "$PROJECT_ID" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location global --display-name "GitHub" --project "$PROJECT_ID"
gcloud iam workload-identity-pools providers describe github-repo --location global --workload-identity-pool github --project "$PROJECT_ID" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc github-repo --location global --workload-identity-pool github \
    --display-name "first-game repo" --issuer-uri "https://token.actions.githubusercontent.com" \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition "assertion.repository=='$REPO'" --project "$PROJECT_ID"
gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT_ID" \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null

echo
echo "================= DONE. Copy these two values into GitHub ================="
echo "PLAY_WIF_PROVIDER    = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github-repo"
echo "PLAY_SERVICE_ACCOUNT = $SA"
echo "Also invite $SA in Play Console (Users and permissions)."
