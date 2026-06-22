# AWS bootstrap

AWS-backed profiles share one per-account bootstrap layer. Create it once for each AWS account and
backend region, then point profiles at the resulting backend settings. Profiles consume these
outputs; they do not create their own state bucket, lock table, or OIDC provider.

## Scripted bootstrap

After `aws sso login`, run `scripts/bootstrap-aws.sh > deploy/ecs-fargate/backend.hcl` from the repo
root to create missing backend resources and write a single-env ECS backend file. For dev/prod
overlays, pass `--env dev`, `--env prod`, or an explicit `--state-key`. The manual sections below
remain the resource contract.

## Required backend resources

- S3 bucket for Terraform state.
- DynamoDB lock table with a string partition key named `LockID`.
- Optional GitHub OIDC provider and per-env PLAN/APPLY roles for future AWS profile workflows.

Recommended S3 settings:

- Versioning enabled.
- Server-side encryption enabled.
- Public access blocked.
- Bucket name globally unique and account-owned.

Recommended DynamoDB settings:

- Table name scoped to the account or workspace, such as `mcp-shell-terraform-locks`.
- Billing mode `PAY_PER_REQUEST`.
- Partition key `LockID` of type string.

## backend.hcl

Each Terraform profile should accept a partial backend file like this:

```hcl
bucket         = "mcp-shell-terraform-state-<account>-<region>"
key            = "mcp-shell/<profile>/terraform.tfstate"
region         = "us-west-2"
dynamodb_table = "mcp-shell-terraform-locks"
encrypt        = true
```

Use a distinct `key` per profile and environment. The `aws_region` logical input should match the
backend and provider region unless the profile documents a specific exception. In the GitHub Actions
templates, `<ENV>_TF_BACKEND_REGION` is used for both Terraform backend access and AWS credential
configuration.

For ECS Fargate dev/prod overlays, use one state key per environment:

```hcl
key = "mcp-shell/ecs-fargate/dev/terraform.tfstate"
```

```hcl
key = "mcp-shell/ecs-fargate/prod/terraform.tfstate"
```

The general key pattern is:

```hcl
key = "mcp-shell/ecs-fargate/<env>/terraform.tfstate"
```

## Optional GitHub OIDC

The W0 image workflow does not need AWS credentials. Add GitHub OIDC only when an AWS profile later
runs Terraform from GitHub Actions.

OIDC shape:

- Provider: `token.actions.githubusercontent.com`.
- Audience: `sts.amazonaws.com`.
- Role trust restricted to the intended GitHub org/repo and tag, branch, or environment.
- Role permissions scoped to the selected profile resources and role purpose.

Do not store long-lived AWS keys in GitHub secrets for this project when OIDC is available.

## Downstream CD OIDC roles

Downstream consumers that copy the ECS Fargate CD templates into their own repo should create
separate roles per environment:

- `<env>` PLAN role: read/plan permissions. Trusts PRs and `main` from the consumer repo.
- `<env>` APPLY role: write/apply permissions. Trusts the matching GitHub Environment.

Create dev roles first. Create prod roles only when `TF_PROD_ENABLED=true` and a protected `prod`
GitHub Environment exists.

Permission policy examples for manual deploys, plan roles, and apply roles are in
[IAM-POLICIES.md](./IAM-POLICIES.md).

Example PLAN role trust policy shape:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<account-id>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:<org>/<repo>:pull_request",
            "repo:<org>/<repo>:ref:refs/heads/main"
          ]
        }
      }
    }
  ]
}
```

Example APPLY role trust policy shape for dev:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<account-id>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:<org>/<repo>:environment:dev"
        }
      }
    }
  ]
}
```

For prod, use the same APPLY trust shape with:

```json
"token.actions.githubusercontent.com:sub": "repo:<org>/<repo>:environment:prod"
```

AWS IAM trust policies for GitHub OIDC do not support GitHub custom claims. For environment-based
apply roles, branch scoping is enforced in GitHub Actions with workflow `if:` conditions and GitHub
Environment deployment-branch rules.

Set repo variables with placeholders from the consumer account:

```text
TF_PLAN_ENABLED=false
DEV_APPLY_ENABLED=false
TF_PROD_ENABLED=false

DEV_PLAN_ROLE_ARN=<dev-plan-role-arn>
DEV_APPLY_ROLE_ARN=<dev-apply-role-arn>
DEV_TF_BACKEND_BUCKET=<dev-or-shared-state-bucket>
DEV_TF_BACKEND_REGION=<aws-region>
DEV_TF_BACKEND_DYNAMODB_TABLE=<lock-table-name>
DEV_TF_BACKEND_KEY=mcp-shell/ecs-fargate/dev/terraform.tfstate

PROD_PLAN_ROLE_ARN=<prod-plan-role-arn>
PROD_APPLY_ROLE_ARN=<prod-apply-role-arn>
PROD_TF_BACKEND_BUCKET=<prod-or-shared-state-bucket>
PROD_TF_BACKEND_REGION=<aws-region>
PROD_TF_BACKEND_DYNAMODB_TABLE=<lock-table-name>
PROD_TF_BACKEND_KEY=mcp-shell/ecs-fargate/prod/terraform.tfstate
```

Role ARN values are placeholders in these docs. The consumer creates roles in their own AWS account
and stores only the resulting variable names in their repo or environment settings.

## Out of scope for bootstrap

Bootstrap does not create profile resources, DNS records, ACM certificates, Auth0 applications, app
secrets, or container registries. Those belong to the selected profile or operator-owned account
setup.
