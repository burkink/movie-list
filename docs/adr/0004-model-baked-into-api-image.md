# The trained model is built into the API's container image

A manually triggered GitHub Actions workflow downloads MovieLens ml-32m, trains the ALS model, and copies the item factors into the Cloud Run container image, which goes to a private Artifact Registry repository and is then deployed. Nothing is downloaded when the API starts. Each training run produces one immutable image, so rolling back the model is the same as rolling back the code, and the factors stay private, in line with MovieLens's terms against redistributing the data.

## Considered Options

- **Cloudflare R2 or a private Hugging Face repo, downloaded at startup**: one more service and one more credential, and a slower cold start.
- **Training on the Owner's laptop**: what happens today. It isn't reproducible and depends on one machine.

## Consequences

- Adding or Liking a Film never needs a retrain. A Refresh only recomputes the Taste profile against fixed item factors, which takes milliseconds. Retraining is only worth doing when MovieLens publishes a new release.
- Only the latest image or two should be kept, to stay inside Artifact Registry's free storage.
