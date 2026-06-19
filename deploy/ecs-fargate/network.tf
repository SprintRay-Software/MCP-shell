data "aws_vpc" "byo" {
  count = var.create_vpc || var.vpc_id == null ? 0 : 1

  id = var.vpc_id
}

data "aws_subnet" "public_byo" {
  for_each = var.create_vpc ? toset([]) : toset(var.public_subnet_ids)

  id = each.value
}

data "aws_subnet" "private_byo" {
  for_each = var.create_vpc ? toset([]) : toset(var.private_subnet_ids)

  id = each.value
}

locals {
  selected_vpc_id             = var.create_vpc ? aws_vpc.this[0].id : try(data.aws_vpc.byo[0].id, var.vpc_id)
  selected_public_subnet_ids  = var.create_vpc ? aws_subnet.public[*].id : var.public_subnet_ids
  selected_private_subnet_ids = var.create_vpc ? aws_subnet.private[*].id : var.private_subnet_ids
}
