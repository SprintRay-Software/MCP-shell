# ECS Fargate continuous deployment

## 1. Profile fit

Use these inert templates when a downstream consumer wants plan-on-PR and apply-on-merge for the
ECS Fargate profile in their own AWS account. Single-env remains the default; dev+prod is opt-in.

## 2. Copy templates

Copy the workflow examples into the consumer repo:

```bash
mkdir -p .github/workflows .github/scripts deploy/ecs-fargate/environments
cp deploy/ecs-fargate/examples/github-actions/tf-plan.yml.example .github/workflows/tf-plan.yml
cp deploy/ecs-fargate/examples/github-actions/tf-apply.yml.example .github/workflows/tf-apply.yml
cp deploy/ecs-fargate/examples/github-actions/tf.sh.example .github/scripts/tf.sh
chmod +x .github/scripts/tf.sh
```

Copy the environment examples, remove the `.example` suffix, and commit the filled non-secret
configuration.

## 3. Bootstrap AWS state

Create the S3 state bucket, DynamoDB lock table, and GitHub OIDC provider before enabling the
workflows. Follow [../aws-bootstrap.md](../aws-bootstrap.md), using distinct state keys per
environment. With the bootstrap script, pass `--env dev` or `--env prod` to print these keys:

```hcl
key = "mcp-shell/ecs-fargate/dev/terraform.tfstate"
key = "mcp-shell/ecs-fargate/prod/terraform.tfstate"
```

## 4. Create OIDC roles

Create a plan role and apply role per environment. Plan roles should trust the repo pull request
subject and `main`; apply roles should trust GitHub Environment subjects:

```text
repo:<org>/<repo>:pull_request
repo:<org>/<repo>:ref:refs/heads/main
repo:<org>/<repo>:environment:dev
repo:<org>/<repo>:environment:prod
```

Scope each role to the selected AWS account, backend state, and ECS Fargate resources. Permission
policy examples live in [../IAM-POLICIES.md](../IAM-POLICIES.md).

## 5. Set repo variables

Set `TF_PLAN_ENABLED=false` first, then flip it to `true` after the first dry run is ready.
Keep `DEV_APPLY_ENABLED=false` until merge-to-main dev applies are intentionally enabled.

```text
TF_PLAN_ENABLED=false
DEV_APPLY_ENABLED=false
TF_PROD_ENABLED=false

DEV_PLAN_ROLE_ARN=<dev-plan-role-arn>
DEV_APPLY_ROLE_ARN=<dev-apply-role-arn>
DEV_TF_BACKEND_BUCKET=<dev-state-bucket>
DEV_TF_BACKEND_KEY=mcp-shell/ecs-fargate/dev/terraform.tfstate
DEV_TF_BACKEND_REGION=us-west-2
DEV_TF_BACKEND_DYNAMODB_TABLE=<dev-lock-table>

PROD_PLAN_ROLE_ARN=<prod-plan-role-arn>
PROD_APPLY_ROLE_ARN=<prod-apply-role-arn>
PROD_TF_BACKEND_BUCKET=<prod-state-bucket>
PROD_TF_BACKEND_KEY=mcp-shell/ecs-fargate/prod/terraform.tfstate
PROD_TF_BACKEND_REGION=us-west-2
PROD_TF_BACKEND_DYNAMODB_TABLE=<prod-lock-table>
```

`<ENV>_TF_BACKEND_REGION` is also the AWS credentials region used by the workflow. Keep the
environment's `aws_region` tfvar aligned unless the profile documents a specific exception.

## 6. Create GitHub Environments

Create a `dev` environment for merge-to-main applies. Create `prod` only when production promotion is
enabled, and require reviewers on `prod`.

## 7. Fill Terraform inputs

Set the promoted digest once in `deploy/ecs-fargate/environments/common.auto.tfvars`:

```hcl
image_ref = "123456789012.dkr.ecr.us-west-2.amazonaws.com/mcp-shell@sha256:<digest>"
```

Then fill `dev.tfvars` and, if production is enabled, `prod.tfvars`. Keep the logical inputs from
[../README.md#uniform-input-contract](../README.md#uniform-input-contract) verbatim.

## 8. Pull request flow

When `TF_PLAN_ENABLED=true`, pull requests run Terraform plan for `dev`. If `TF_PROD_ENABLED=true`,
the same PR also plans `prod`. Exit code 2 means Terraform found a diff and does not fail the PR;
exit code 1 fails. The workflow writes the plan to both the PR and the job summary.

The AWS-credentialed plan job runs only for same-repository PRs; fork PRs do not receive AWS
credentials.

## 9. Dev apply flow

When `DEV_APPLY_ENABLED=true`, merging to `main` applies `dev` with the dev apply role and the `dev`
GitHub Environment. After apply, the workflow runs a second plan and fails unless the result is
zero-diff. Leave `TF_PLAN_ENABLED` for PR plans; do not use it as the dev apply switch.

## 10. Prod promotion flow

Production never runs from a pull request or merge. Dispatch `Terraform apply` manually from `main`
after `TF_PROD_ENABLED=true`. The `prod` GitHub Environment approval gate runs before assuming the
prod apply role. Prod consumes the same `common.auto.tfvars` image digest that dev already used.

## 11. Disable or troubleshoot

Set `TF_PLAN_ENABLED=false` to disable PR plans. Set `DEV_APPLY_ENABLED=false` to disable
merge-to-main dev applies. Set `TF_PROD_ENABLED=false` to keep prod out of the plan matrix and
disable manual prod apply. If OIDC fails, inspect the role trust subject first; if Terraform init
fails, compare the rendered backend variables to the expected state bucket, key, region, and lock
table.
