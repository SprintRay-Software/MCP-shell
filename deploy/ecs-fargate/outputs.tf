output "service_url" {
  description = "External service URL."
  value       = var.public_base_url
}

output "dns_target_hostname" {
  description = "DNS target for hostname: ALB by default, CloudFront when enabled."
  value       = var.enable_cloudfront_waf ? aws_cloudfront_distribution.this[0].domain_name : aws_lb.this.dns_name
}

output "alb_dns_name" {
  description = "ALB DNS name."
  value       = aws_lb.this.dns_name
}

output "alb_zone_id" {
  description = "ALB hosted zone ID for Route53 alias records."
  value       = aws_lb.this.zone_id
}

output "cloudfront_domain_name" {
  description = "CloudFront domain name when enable_cloudfront_waf is true."
  value       = try(aws_cloudfront_distribution.this[0].domain_name, null)
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID when enable_cloudfront_waf is true."
  value       = try(aws_cloudfront_distribution.this[0].id, null)
}

output "ecs_cluster_name" {
  description = "ECS cluster name."
  value       = aws_ecs_cluster.this.name
}

output "ecs_service_name" {
  description = "ECS service name."
  value       = aws_ecs_service.this.name
}

output "log_group_name" {
  description = "CloudWatch log group name."
  value       = aws_cloudwatch_log_group.app.name
}

output "task_role_arn" {
  description = "ECS task role ARN."
  value       = aws_iam_role.task.arn
}

output "execution_role_arn" {
  description = "ECS execution role ARN."
  value       = aws_iam_role.execution.arn
}
